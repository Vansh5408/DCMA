import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { buildAppConfig } from '../src/config/configuration.js';
import { validateApiEnv } from '../src/config/env.schema.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { TenantTransactionService } from '../src/database/tenant-transaction.service.js';
import { AuthEmailDeliveryService } from '../src/modules/auth/email/auth-email.service.js';
import { IamNotificationService } from '../src/modules/iam/notifications/iam-notification.service.js';

function assertSafeTestDatabaseUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName.toLowerCase().includes('test')) {
    throw new Error(`Refusing to run PostgreSQL IAM tests against non-test database "${dbName}".`);
  }
  return rawUrl;
}

function parseSetCookies(header: string[] | string | undefined): Record<string, string> {
  const list = Array.isArray(header) ? header : header ? [header] : [];
  const out: Record<string, string> = {};
  for (const item of list) {
    const pair = item.split(';')[0] ?? '';
    const idx = pair.indexOf('=');
    if (idx > 0) {
      out[pair.slice(0, idx).trim()] = decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return out;
}

describe('PostgreSQL Module 03 IAM, Invitation, Append-Only Audit & RLS Isolation (db-spec)', () => {
  let migrationPool: Pool;
  let migrationUrl: string;
  let runtimeUrl: string;
  let runtimeApp: INestApplication;
  let runtimePrisma: PrismaService;
  let runtimeTx: TenantTransactionService;
  let authEmail: AuthEmailDeliveryService;
  let iamNotifications: IamNotificationService;

  beforeAll(async () => {
    const rawMigrationUrl =
      process.env['TEST_DATABASE_URL'] ??
      process.env['MIGRATION_DATABASE_URL'] ??
      process.env['DATABASE_URL'];
    if (!rawMigrationUrl) {
      throw new Error('TEST_DATABASE_URL (or DATABASE_URL) is required for iam.db-spec.ts.');
    }

    migrationUrl = assertSafeTestDatabaseUrl(rawMigrationUrl);
    const apiRoot = process.cwd();
    const prismaBin = resolve(
      apiRoot,
      'node_modules',
      '.bin',
      process.platform === 'win32' ? 'prisma.cmd' : 'prisma',
    );

    execFileSync(prismaBin, ['migrate', 'deploy'], {
      cwd: apiRoot,
      env: { ...process.env, DATABASE_URL: migrationUrl, MIGRATION_DATABASE_URL: migrationUrl },
      stdio: 'pipe',
    });

    migrationPool = new Pool({ connectionString: migrationUrl, max: 2 });

    const explicitRuntimeUrl = process.env['TEST_RUNTIME_DATABASE_URL'];
    if (explicitRuntimeUrl) {
      runtimeUrl = assertSafeTestDatabaseUrl(explicitRuntimeUrl);
    } else {
      const ephemeralPassword = randomBytes(16).toString('hex');
      const client = await migrationPool.connect();
      try {
        await client.query(`
          DO $$
          BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_app') THEN
              CREATE ROLE dcam_app LOGIN PASSWORD '${ephemeralPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;
            ELSE
              ALTER ROLE dcam_app WITH LOGIN PASSWORD '${ephemeralPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;
            END IF;
          END
          $$;
        `);
        await client.query('GRANT USAGE ON SCHEMA public TO dcam_app;');
        await client.query(
          'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "tenants", "organization_settings", "users", "tenant_memberships", "user_credentials", "auth_sessions", "refresh_tokens", "password_reset_tokens", "email_verification_tokens", "roles", "role_permissions", "membership_roles", "organization_invitations", "organization_invitation_roles" TO dcam_app;',
        );
        await client.query(
          'GRANT SELECT, INSERT ON TABLE "organization_audit_events" TO dcam_app;',
        );
        await client.query('GRANT SELECT ON TABLE "permissions" TO dcam_app;');
        await client.query('GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO dcam_app;');
        await client.query('REVOKE ALL ON TABLE "_prisma_migrations" FROM dcam_app;');
      } finally {
        client.release();
      }

      const parsed = new URL(migrationUrl);
      parsed.username = 'dcam_app';
      parsed.password = ephemeralPassword;
      runtimeUrl = parsed.toString();
    }

    process.env['NODE_ENV'] = 'test';
    process.env['DATABASE_URL'] = runtimeUrl;
    process.env['JWT_SECRET'] = 'pg_iam_integration_test_secret_at_least_32_characters';
    process.env['AUTH_RATE_LIMIT_MAX'] = '300';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ConfigService)
      .useValue(new ConfigService(buildAppConfig(validateApiEnv(process.env))))
      .compile();

    runtimeApp = moduleRef.createNestApplication();
    configureApp(runtimeApp);
    await runtimeApp.init();

    runtimePrisma = runtimeApp.get(PrismaService);
    runtimeTx = runtimeApp.get(TenantTransactionService);
    authEmail = runtimeApp.get(AuthEmailDeliveryService);
    iamNotifications = runtimeApp.get(IamNotificationService);
  });

  async function cleanTables() {
    await migrationPool.query(`
      UPDATE "tenants" SET "owner_membership_id" = NULL;
      DELETE FROM "membership_site_assignments";
      DELETE FROM "facility_rows";
      DELETE FROM "rooms";
      DELETE FROM "floors";
      DELETE FROM "buildings";
      DELETE FROM "sites";
      DELETE FROM "organization_audit_events";
      DELETE FROM "organization_invitation_roles";
      DELETE FROM "organization_invitations";
      DELETE FROM "organization_settings";
      DELETE FROM "membership_roles";
      DELETE FROM "role_permissions" WHERE "tenant_id" IS NOT NULL;
      DELETE FROM "roles" WHERE "is_system_role" = false;
      DELETE FROM "refresh_tokens";
      DELETE FROM "auth_sessions";
      DELETE FROM "password_reset_tokens";
      DELETE FROM "email_verification_tokens";
      DELETE FROM "user_credentials";
      DELETE FROM "tenant_memberships";
      DELETE FROM "tenants";
      DELETE FROM "users";
    `);
  }

  beforeEach(async () => {
    authEmail.clearOutboxForTesting();
    iamNotifications.clearOutboxForTesting();
    await cleanTables();
  });

  afterAll(async () => {
    if (migrationPool) await cleanTables();
    if (runtimeApp) await runtimeApp.close();
    if (migrationPool) await migrationPool.end();
  });

  it('enforces PostgreSQL RLS and append-only audit grants under dcam_app across invitations, roles, and membership transitions', async () => {
    const server = runtimeApp.getHttpServer() as App;

    // dcam_app without active tenant context cannot inspect invitations or audit logs
    expect(await runtimePrisma.organizationInvitation.findMany()).toEqual([]);
    expect(await runtimePrisma.organizationAuditEvent.findMany()).toEqual([]);

    // Register & verify Owner A and Engineer
    await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: 'pg-owner-a@dcam.io',
        password: 'PgOwnerPassword!123',
        displayName: 'PG Owner Alpha',
      })
      .expect(201);
    const ownerVerifyToken = authEmail
      .getOutboxForTesting()
      .find((i) => i.toEmail === 'pg-owner-a@dcam.io')!.token!;
    await request(server)
      .post('/api/v1/auth/verify-email/confirm')
      .send({ token: ownerVerifyToken })
      .expect(200);

    const ownerLogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'pg-owner-a@dcam.io', password: 'PgOwnerPassword!123' })
      .expect(200);
    let ownerCookies = parseSetCookies(ownerLogin.headers['set-cookie']);

    const orgRes = await request(server)
      .post('/api/v1/organizations')
      .set(
        'Cookie',
        `dcam_access_token=${encodeURIComponent(ownerCookies['dcam_access_token']!)}; dcam_csrf_token=${encodeURIComponent(ownerCookies['dcam_csrf_token']!)}`,
      )
      .set('X-CSRF-Token', ownerCookies['dcam_csrf_token']!)
      .send({
        name: 'PG Verified Colo',
        organizationType: 'COLOCATION_PROVIDER',
        activateInSession: true,
      })
      .expect(201);
    const orgId = orgRes.body.data.organization.id as string;
    ownerCookies = { ...ownerCookies, ...parseSetCookies(orgRes.headers['set-cookie']) };

    const ownerHeader = `dcam_access_token=${encodeURIComponent(ownerCookies['dcam_access_token']!)}; dcam_csrf_token=${encodeURIComponent(ownerCookies['dcam_csrf_token']!)}`;

    const rolesRes = await request(server)
      .get(`/api/v1/organizations/${orgId}/roles`)
      .set('Cookie', ownerHeader)
      .expect(200);
    const nocRole = (rolesRes.body.data as Array<{ id: string; slug: string }>).find(
      (r) => r.slug === 'noc_engineer',
    )!;

    await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: 'pg-tech@dcam.io',
        password: 'PgTechPassword!123',
        displayName: 'PG Tech',
      })
      .expect(201);
    const techVerifyToken = authEmail
      .getOutboxForTesting()
      .find((i) => i.toEmail === 'pg-tech@dcam.io')!.token!;
    await request(server)
      .post('/api/v1/auth/verify-email/confirm')
      .send({ token: techVerifyToken })
      .expect(200);

    const techLogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'pg-tech@dcam.io', password: 'PgTechPassword!123' })
      .expect(200);
    const techCookies = parseSetCookies(techLogin.headers['set-cookie']);
    const techHeader = `dcam_access_token=${encodeURIComponent(techCookies['dcam_access_token']!)}; dcam_csrf_token=${encodeURIComponent(techCookies['dcam_csrf_token']!)}`;

    const invRes = await request(server)
      .post(`/api/v1/organizations/${orgId}/invitations`)
      .set('Cookie', ownerHeader)
      .set('X-CSRF-Token', ownerCookies['dcam_csrf_token']!)
      .send({ email: 'pg-tech@dcam.io', roleIds: [nocRole.id] })
      .expect(201);

    const rawInviteToken = iamNotifications
      .getOutboxForTesting()
      .find((i) => i.invitationId === invRes.body.data.id)!.token!;

    const acceptRes = await request(server)
      .post('/api/v1/invitations/accept')
      .set('Cookie', techHeader)
      .set('X-CSRF-Token', techCookies['dcam_csrf_token']!)
      .send({ token: rawInviteToken })
      .expect(200);
    const techMembershipId = acceptRes.body.data.membershipId as string;

    // Suspend & verify PostgreSQL Security Definer + append-only audit
    await request(server)
      .patch(`/api/v1/organizations/${orgId}/members/${techMembershipId}/status`)
      .set('Cookie', ownerHeader)
      .set('X-CSRF-Token', ownerCookies['dcam_csrf_token']!)
      .send({ status: 'SUSPENDED', reason: 'PG RLS suspension verification' })
      .expect(200);

    // Direct UPDATE/DELETE against organization_audit_events must be rejected even under tenant context
    await expect(
      runtimeTx.executeScopedVerificationTransaction(
        { userId: randomUUID(), tenantId: orgId },
        async (tx) =>
          tx.organizationAuditEvent.deleteMany({
            where: { tenantId: orgId },
          }),
      ),
    ).rejects.toThrow();
  });
});

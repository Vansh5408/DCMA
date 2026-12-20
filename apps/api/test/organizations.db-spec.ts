import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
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
import { AuthEmailDeliveryService } from '../src/modules/auth/email/auth-email.service.js';

function assertSafeTestDatabaseUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName.toLowerCase().includes('test')) {
    throw new Error(`Refusing to run PostgreSQL org tests against non-test database "${dbName}".`);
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

describe('PostgreSQL Module 02 Organization Provisioning & RLS Isolation (db-spec)', () => {
  let migrationPool: Pool;
  let migrationUrl: string;
  let runtimeUrl: string;
  let runtimeApp: INestApplication;
  let runtimePrisma: PrismaService;
  let emailDelivery: AuthEmailDeliveryService;

  beforeAll(async () => {
    const rawMigrationUrl =
      process.env['TEST_DATABASE_URL'] ??
      process.env['MIGRATION_DATABASE_URL'] ??
      process.env['DATABASE_URL'];
    if (!rawMigrationUrl) {
      throw new Error(
        'TEST_DATABASE_URL (or DATABASE_URL) is required for organizations.db-spec.ts.',
      );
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
          'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "tenants", "organization_settings", "users", "tenant_memberships", "user_credentials", "auth_sessions", "refresh_tokens", "password_reset_tokens", "email_verification_tokens", "roles", "role_permissions", "membership_roles" TO dcam_app;',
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
    process.env['JWT_SECRET'] = 'pg_org_integration_test_secret_at_least_32_characters';
    process.env['AUTH_RATE_LIMIT_MAX'] = '200';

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
    emailDelivery = runtimeApp.get(AuthEmailDeliveryService);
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
    emailDelivery.clearOutboxForTesting();
    await cleanTables();
  });

  afterAll(async () => {
    if (migrationPool) await cleanTables();
    if (runtimeApp) await runtimeApp.close();
    if (migrationPool) await migrationPool.end();
  });

  it('provisions organizations atomically under dcam_app and enforces PostgreSQL RLS on tenants and organization_settings', async () => {
    const server = runtimeApp.getHttpServer() as App;

    // Runtime role dcam_app cannot read or insert tenants directly outside SECURITY DEFINER bootstrap.
    expect(await runtimePrisma.tenant.findMany()).toEqual([]);
    expect(await runtimePrisma.organizationSettings.findMany()).toEqual([]);
    await expect(
      runtimePrisma.tenant.create({
        data: { name: 'Bypass Tenant', slug: 'bypass-tenant' },
      }),
    ).rejects.toThrow();

    // Register & verify User A and User B via HTTP + real PostgreSQL.
    const pass = 'PostgresOrg!Strong99';
    const regA = await request(server)
      .post('/api/v1/auth/register')
      .send({ email: 'orgdb.a@dcam.io', password: pass, displayName: 'DB Owner A' })
      .expect(201);
    const tokA = [...emailDelivery.getOutboxForTesting()]
      .reverse()
      .find((m) => m.kind === 'email_verification' && m.userId === regA.body.data.user.id)!;
    await request(server)
      .post('/api/v1/auth/verify-email/confirm')
      .send({ token: tokA.token })
      .expect(200);
    const loginA = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'orgdb.a@dcam.io', password: pass })
      .expect(200);
    const cookiesA = parseSetCookies(loginA.headers['set-cookie']);

    const regB = await request(server)
      .post('/api/v1/auth/register')
      .send({ email: 'orgdb.b@dcam.io', password: pass, displayName: 'DB Owner B' })
      .expect(201);
    const tokB = [...emailDelivery.getOutboxForTesting()]
      .reverse()
      .find((m) => m.kind === 'email_verification' && m.userId === regB.body.data.user.id)!;
    await request(server)
      .post('/api/v1/auth/verify-email/confirm')
      .send({ token: tokB.token })
      .expect(200);
    const loginB = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'orgdb.b@dcam.io', password: pass })
      .expect(200);
    const cookiesB = parseSetCookies(loginB.headers['set-cookie']);

    // Provision Org A cleanly via POST /api/v1/organizations under dcam_app.
    const createA = await request(server)
      .post('/api/v1/organizations')
      .set(
        'Cookie',
        `dcam_access_token=${cookiesA['dcam_access_token']}; dcam_csrf_token=${cookiesA['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', cookiesA['dcam_csrf_token']!)
      .send({
        name: 'PG Alpha Data Centers',
        organizationType: 'COLOCATION_PROVIDER',
        organizationCode: 'pg_alpha',
        timezone: 'America/New_York',
      })
      .expect(201);
    const orgAId = createA.body.data.organization.id as string;
    const activeCookiesA = {
      ...cookiesA,
      ...parseSetCookies(createA.headers['set-cookie']),
    };

    // Provision Org B.
    const createB = await request(server)
      .post('/api/v1/organizations')
      .set(
        'Cookie',
        `dcam_access_token=${cookiesB['dcam_access_token']}; dcam_csrf_token=${cookiesB['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', cookiesB['dcam_csrf_token']!)
      .send({
        name: 'PG Beta Operations',
        organizationType: 'ENTERPRISE_IT',
        timezone: 'UTC',
      })
      .expect(201);
    const orgBId = createB.body.data.organization.id as string;

    // Duplicate org code rejected via DB partial unique index without leaving partial rows!
    await request(server)
      .post('/api/v1/organizations')
      .set(
        'Cookie',
        `dcam_access_token=${activeCookiesA['dcam_access_token']}; dcam_csrf_token=${activeCookiesA['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', activeCookiesA['dcam_csrf_token']!)
      .send({
        name: 'PG Alpha Duplicate Code',
        organizationType: 'ENTERPRISE_IT',
        organizationCode: 'PG_ALPHA',
      })
      .expect(409);

    // Cross-tenant read/write denied cleanly under PostgreSQL + NestJS.
    await request(server)
      .get(`/api/v1/organizations/${orgBId}`)
      .set('Cookie', `dcam_access_token=${activeCookiesA['dcam_access_token']}`)
      .expect(403);
    await request(server)
      .patch(`/api/v1/organizations/${orgBId}/settings`)
      .set(
        'Cookie',
        `dcam_access_token=${activeCookiesA['dcam_access_token']}; dcam_csrf_token=${activeCookiesA['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', activeCookiesA['dcam_csrf_token']!)
      .send({ timezone: 'Europe/London' })
      .expect(403);

    // Unscoped direct reads return zero settings and zero tenants.
    expect(await runtimePrisma.organizationSettings.findMany()).toEqual([]);
    expect(await runtimePrisma.tenant.findMany()).toEqual([]);

    // Delete on tenants forbidden for dcam_app even with ID.
    await expect(runtimePrisma.tenant.delete({ where: { id: orgAId } })).rejects.toThrow();
  }, 30_000);
});

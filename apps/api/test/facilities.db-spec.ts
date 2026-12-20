import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DCAM_PERMISSION_CATALOG } from '@dcam/contracts';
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
import { sealAuthorizedTenantContext } from '../src/security/context/tenant-context.types.js';

function assertSafeTestDatabaseUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName.toLowerCase().includes('test')) {
    throw new Error(
      `Refusing to run PostgreSQL Facilities tests against non-test database "${dbName}".`,
    );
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

describe('PostgreSQL Module 04 Site & Facility Hierarchy, Composite FKs & RLS (db-spec)', () => {
  let migrationPool: Pool;
  let migrationUrl: string;
  let runtimeUrl: string;
  let runtimeApp: INestApplication;
  let runtimePrisma: PrismaService;
  let runtimeTx: TenantTransactionService;
  let authEmail: AuthEmailDeliveryService;

  beforeAll(async () => {
    const rawMigrationUrl =
      process.env['TEST_DATABASE_URL'] ??
      process.env['MIGRATION_DATABASE_URL'] ??
      process.env['DATABASE_URL'];
    if (!rawMigrationUrl) {
      throw new Error('TEST_DATABASE_URL (or DATABASE_URL) is required for facilities.db-spec.ts.');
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
          'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "tenants", "organization_settings", "users", "tenant_memberships", "user_credentials", "auth_sessions", "refresh_tokens", "password_reset_tokens", "email_verification_tokens", "roles", "role_permissions", "membership_roles", "organization_invitations", "organization_invitation_roles", "membership_site_assignments" TO dcam_app;',
        );
        await client.query(
          'GRANT SELECT, INSERT, UPDATE ON TABLE "sites", "buildings", "floors", "rooms", "facility_rows" TO dcam_app;',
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
    process.env['JWT_SECRET'] = 'pg_facilities_integration_test_secret_at_least_32_chars';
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
    await cleanTables();
  });

  afterAll(async () => {
    if (migrationPool) await cleanTables();
    if (runtimeApp) await runtimeApp.close();
    if (migrationPool) await migrationPool.end();
  });

  it('enforces forced RLS, composite parent-tenant FK isolation, and DELETE denial under dcam_app', async () => {
    const server = runtimeApp.getHttpServer() as App;

    // Seed permissions match DCAM_PERMISSION_CATALOG length (104 keys)
    const permissions = await runtimePrisma.permission.findMany();
    expect(permissions).toHaveLength(DCAM_PERMISSION_CATALOG.length);

    // Without active tenant context, runtime queries return zero facility rows
    expect(await runtimePrisma.site.findMany()).toEqual([]);
    expect(await runtimePrisma.building.findMany()).toEqual([]);
    expect(await runtimePrisma.floor.findMany()).toEqual([]);
    expect(await runtimePrisma.room.findMany()).toEqual([]);
    expect(await runtimePrisma.facilityRow.findMany()).toEqual([]);
    expect(await runtimePrisma.membershipSiteAssignment.findMany()).toEqual([]);

    // Register & provision Tenant A and Tenant B
    const createTenantOwner = async (email: string, displayName: string, orgName: string) => {
      await request(server)
        .post('/api/v1/auth/register')
        .send({ email, password: 'PgFacilityPassword!123', displayName })
        .expect(201);
      const token = authEmail.getOutboxForTesting().find((m) => m.toEmail === email)!.token!;
      await request(server).post('/api/v1/auth/verify-email/confirm').send({ token }).expect(200);
      const login = await request(server)
        .post('/api/v1/auth/login')
        .send({ email, password: 'PgFacilityPassword!123' })
        .expect(200);
      let cookies = parseSetCookies(login.headers['set-cookie']);

      const orgRes = await request(server)
        .post('/api/v1/organizations')
        .set(
          'Cookie',
          `dcam_access_token=${encodeURIComponent(cookies['dcam_access_token']!)}; dcam_csrf_token=${encodeURIComponent(cookies['dcam_csrf_token']!)}`,
        )
        .set('X-CSRF-Token', cookies['dcam_csrf_token']!)
        .send({
          name: orgName,
          organizationType: 'COLOCATION_PROVIDER',
          activateInSession: true,
        })
        .expect(201);

      cookies = { ...cookies, ...parseSetCookies(orgRes.headers['set-cookie']) };
      return {
        userId: login.body.data.user.id as string,
        orgId: orgRes.body.data.organization.id as string,
        membershipId: orgRes.body.data.organization.ownerMembershipId as string,
        cookies,
      };
    };

    const ownerA = await createTenantOwner(
      'pg-fac-a@dcam.io',
      'PG Owner A',
      'Tenant Alpha Facility',
    );
    const ownerB = await createTenantOwner(
      'pg-fac-b@dcam.io',
      'PG Owner B',
      'Tenant Beta Facility',
    );

    const headerA = `dcam_access_token=${encodeURIComponent(ownerA.cookies['dcam_access_token']!)}; dcam_csrf_token=${encodeURIComponent(ownerA.cookies['dcam_csrf_token']!)}`;
    const headerB = `dcam_access_token=${encodeURIComponent(ownerB.cookies['dcam_access_token']!)}; dcam_csrf_token=${encodeURIComponent(ownerB.cookies['dcam_csrf_token']!)}`;

    // Owner A builds complete 5-level hierarchy under real PostgreSQL runtime role dcam_app
    const siteARes = await request(server)
      .post('/api/v1/sites')
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({
        name: 'Ashburn One',
        siteCode: 'IAD-1',
        siteType: 'COLOCATION_DATA_CENTER',
        country: 'United States',
        city: 'Ashburn',
        addressLine1: '1 Data Center Way',
      })
      .expect(201);
    const siteAId = siteARes.body.data.id as string;

    const bldgARes = await request(server)
      .post(`/api/v1/sites/${siteAId}/buildings`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({ name: 'Hall Building A', buildingCode: 'BLDG-A' })
      .expect(201);
    const bldgAId = bldgARes.body.data.id as string;

    const floorARes = await request(server)
      .post(`/api/v1/buildings/${bldgAId}/floors`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({ name: 'Ground Concourse', floorCode: 'FL-00', floorLevel: 0 })
      .expect(201);
    const floorAId = floorARes.body.data.id as string;

    const roomARes = await request(server)
      .post(`/api/v1/floors/${floorAId}/rooms`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({
        name: 'Data Hall 1',
        roomCode: 'DH-01',
        roomType: 'DATA_HALL',
        areaSqm: '1500.00',
      })
      .expect(201);
    const roomAId = roomARes.body.data.id as string;

    const rowARes = await request(server)
      .post(`/api/v1/rooms/${roomAId}/rows`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({ name: 'Row A', rowCode: 'ROW-A', orientation: 'COLD_AISLE_CONTAINMENT' })
      .expect(201);
    const rowAId = rowARes.body.data.id as string;

    // Cross-tenant HTTP read & child attachment attempts return 404 from Tenant B context
    await request(server).get(`/api/v1/sites/${siteAId}`).set('Cookie', headerB).expect(404);
    await request(server)
      .post(`/api/v1/sites/${siteAId}/buildings`)
      .set('Cookie', headerB)
      .set('X-CSRF-Token', ownerB.cookies['dcam_csrf_token']!)
      .send({ name: 'Cross-Tenant Bldg', buildingCode: 'X-1' })
      .expect(404);

    // Direct DB RLS & composite FK test under dcam_app scoped to Tenant B
    const ctxB = sealAuthorizedTenantContext({
      userId: ownerB.userId,
      tenantId: ownerB.orgId,
      tenantSlug: 'tenant-beta-facility',
      tenantStatus: 'ACTIVE',
      membershipId: ownerB.membershipId,
      membershipStatus: 'ACTIVE',
      joinedAt: new Date(),
      actorType: 'USER',
      roles: ['organization_owner'],
      permissions: ['sites:read'],
      correlationId: 'pg-rls-cross-tenant-check',
    });

    await expect(runtimeTx.withTenantContext(ctxB, (tx) => tx.site.findMany())).resolves.toEqual(
      [],
    );

    await expect(
      runtimeTx.withTenantContext(ctxB, (tx) =>
        tx.building.create({
          data: {
            id: randomUUID(),
            tenantId: ownerB.orgId,
            siteId: siteAId,
            name: 'FK Bypass Building',
            buildingCode: 'BYP-01',
          },
        }),
      ),
    ).rejects.toThrow();

    // Runtime role dcam_app is prohibited from executing DELETE on facility tables
    const ctxA = sealAuthorizedTenantContext({
      userId: ownerA.userId,
      tenantId: ownerA.orgId,
      tenantSlug: 'tenant-alpha-facility',
      tenantStatus: 'ACTIVE',
      membershipId: ownerA.membershipId,
      membershipStatus: 'ACTIVE',
      joinedAt: new Date(),
      actorType: 'USER',
      roles: ['organization_owner'],
      permissions: ['sites:read'],
      correlationId: 'pg-rls-delete-denial-check',
    });

    await expect(
      runtimeTx.withTenantContext(ctxA, (tx) => tx.facilityRow.delete({ where: { id: rowAId } })),
    ).rejects.toThrow();
    await expect(
      runtimeTx.withTenantContext(ctxA, (tx) => tx.site.delete({ where: { id: siteAId } })),
    ).rejects.toThrow();
  });
});

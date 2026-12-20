import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Controller, Get, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DCAM_PERMISSION_CATALOG, SYSTEM_ROLE_SLUGS, SYSTEM_ROLE_TEMPLATES } from '@dcam/contracts';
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
import type { AuthorizedTenantContext } from '../src/security/context/tenant-context.types.js';
import { CurrentTenant } from '../src/security/decorators/current-tenant.decorator.js';
import { RequirePermissions } from '../src/security/decorators/require-permissions.decorator.js';

function assertSafeTestDatabaseUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName.toLowerCase().includes('test')) {
    throw new Error(
      `Refusing to run PostgreSQL auth/RBAC tests against non-test database "${dbName}".`,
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

@Controller('__db-rbac-probe')
class DbRbacProbeController {
  @Get('assets')
  @RequirePermissions('assets:read')
  readAssets(@CurrentTenant() tenant: AuthorizedTenantContext) {
    return { tenantId: tenant.tenantId, resource: 'assets' };
  }

  @Get('sites-create')
  @RequirePermissions('sites:create')
  createSites(@CurrentTenant() tenant: AuthorizedTenantContext) {
    return { tenantId: tenant.tenantId, resource: 'sites:create' };
  }
}

describe('PostgreSQL AuthN, Refresh Rotation & Tenant-Scoped RBAC RLS (db-spec)', () => {
  let migrationPool: Pool;
  let migrationUrl: string;
  let runtimeUrl: string;
  let runtimeApp: INestApplication;
  let runtimePrisma: PrismaService;
  let runtimeTx: TenantTransactionService;
  let emailDelivery: AuthEmailDeliveryService;

  beforeAll(async () => {
    const rawMigrationUrl =
      process.env['TEST_DATABASE_URL'] ??
      process.env['MIGRATION_DATABASE_URL'] ??
      process.env['DATABASE_URL'];
    if (!rawMigrationUrl) {
      throw new Error(
        'TEST_DATABASE_URL (or DATABASE_URL pointing to a test DB) is required for auth-rbac.db-spec.ts.',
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
      const ephemeralAppPassword = randomBytes(16).toString('hex');
      const client = await migrationPool.connect();
      try {
        await client.query(`
          DO $$
          BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_app') THEN
              CREATE ROLE dcam_app LOGIN PASSWORD '${ephemeralAppPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;
            ELSE
              ALTER ROLE dcam_app WITH LOGIN PASSWORD '${ephemeralAppPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOREPLICATION;
            END IF;
          END
          $$;
        `);
        await client.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC;');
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
      parsed.password = ephemeralAppPassword;
      runtimeUrl = parsed.toString();
    }

    process.env['NODE_ENV'] = 'test';
    process.env['DATABASE_URL'] = runtimeUrl;
    process.env['JWT_SECRET'] = 'pg_integration_test_jwt_secret_at_least_32_characters';
    process.env['AUTH_RATE_LIMIT_MAX'] = '200';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [DbRbacProbeController],
    })
      .overrideProvider(ConfigService)
      .useValue(new ConfigService(buildAppConfig(validateApiEnv(process.env))))
      .compile();

    runtimeApp = moduleRef.createNestApplication();
    configureApp(runtimeApp);
    await runtimeApp.init();

    runtimePrisma = runtimeApp.get(PrismaService);
    runtimeTx = runtimeApp.get(TenantTransactionService);
    emailDelivery = runtimeApp.get(AuthEmailDeliveryService);
  });

  async function resetNonCatalogTables(): Promise<void> {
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
    await resetNonCatalogTables();
  });

  afterAll(async () => {
    if (migrationPool) {
      await resetNonCatalogTables();
    }
    if (runtimeApp) {
      await runtimeApp.close();
    }
    if (migrationPool) {
      await migrationPool.end();
    }
  });

  it('verifies RBAC catalog seed parity and least-privilege immutability under dcam_app', async () => {
    const permissions = await runtimePrisma.permission.findMany();
    expect(permissions).toHaveLength(DCAM_PERMISSION_CATALOG.length);

    const systemRoles = await runtimePrisma.role.findMany({
      where: { isSystemRole: true },
    });
    expect(systemRoles).toHaveLength(SYSTEM_ROLE_TEMPLATES.length);

    // dcam_app has SELECT-only on permissions and cannot mutate system roles via RLS.
    await expect(
      runtimePrisma.permission.create({
        data: {
          permissionKey: 'rogue:perm',
          module: 'rogue',
          action: 'perm',
          description: 'must fail',
        },
      }),
    ).rejects.toThrow();

    await expect(
      runtimePrisma.role.create({
        data: {
          slug: 'rogue_system_role',
          name: 'Rogue System Role',
          description: 'must fail',
          scope: 'SYSTEM',
          isSystemRole: true,
          tenantId: null,
        },
      }),
    ).rejects.toThrow();
  });

  it('executes full PostgreSQL auth, concurrent refresh reuse protection, tenant switching, and RLS-enforced RBAC', async () => {
    const server = runtimeApp.getHttpServer() as App;

    const tenantAId = randomUUID();
    const tenantBId = randomUUID();
    await migrationPool.query(
      `INSERT INTO "tenants" ("id", "name", "slug", "status", "created_at", "updated_at")
       VALUES ($1, 'DB Alpha DC', 'db-alpha-dc', 'ACTIVE', NOW(), NOW()),
              ($2, 'DB Beta DC', 'db-beta-dc', 'ACTIVE', NOW(), NOW())`,
      [tenantAId, tenantBId],
    );
    const tenantA = { id: tenantAId };
    const tenantB = { id: tenantBId };

    // Register & verify user via real HTTP + PostgreSQL.
    const regRes = await request(server)
      .post('/api/v1/auth/register')
      .send({
        email: 'pg.admin@dcam.io',
        password: 'PostgresAuth!Strong99',
        displayName: 'PG Admin',
      })
      .expect(201);
    const userId = regRes.body.data.user.id as string;

    const verifyItem = [...emailDelivery.getOutboxForTesting()]
      .reverse()
      .find((item) => item.kind === 'email_verification');
    expect(verifyItem).toBeDefined();

    await request(server)
      .post('/api/v1/auth/verify-email/confirm')
      .send({ token: verifyItem!.token })
      .expect(200);

    // Assign Owner role in Tenant A and Client Viewer role in Tenant B inside RLS transactions.
    const ownerRole = await runtimePrisma.role.findFirstOrThrow({
      where: { slug: SYSTEM_ROLE_SLUGS.ORGANIZATION_OWNER, isSystemRole: true },
    });
    const viewerRole = await runtimePrisma.role.findFirstOrThrow({
      where: { slug: SYSTEM_ROLE_SLUGS.CLIENT_VIEWER, isSystemRole: true },
    });

    await runtimeTx.executeScopedVerificationTransaction(
      { userId, tenantId: tenantA.id },
      async (tx) => {
        const mA = await tx.tenantMembership.create({
          data: {
            tenantId: tenantA.id,
            userId,
            status: 'ACTIVE',
            joinedAt: new Date(),
          },
        });
        await tx.membershipRole.create({
          data: {
            tenantId: tenantA.id,
            membershipId: mA.id,
            roleId: ownerRole.id,
          },
        });
      },
    );

    await runtimeTx.executeScopedVerificationTransaction(
      { userId, tenantId: tenantB.id },
      async (tx) => {
        const mB = await tx.tenantMembership.create({
          data: {
            tenantId: tenantB.id,
            userId,
            status: 'ACTIVE',
            joinedAt: new Date(),
          },
        });
        await tx.membershipRole.create({
          data: {
            tenantId: tenantB.id,
            membershipId: mB.id,
            roleId: viewerRole.id,
          },
        });
      },
    );

    // Login into Tenant A -> authorized for Owner permissions.
    const loginRes = await request(server)
      .post('/api/v1/auth/login')
      .send({
        email: 'pg.admin@dcam.io',
        password: 'PostgresAuth!Strong99',
        tenantId: tenantA.id,
      })
      .expect(200);
    const cookiesA = parseSetCookies(loginRes.headers['set-cookie']);

    await request(server)
      .get('/api/v1/__db-rbac-probe/sites-create')
      .set('Cookie', `dcam_access_token=${cookiesA['dcam_access_token']}`)
      .expect(200);

    // Create custom role in Tenant A under RLS.
    const customRoleRes = await request(server)
      .post('/api/v1/rbac/roles')
      .set(
        'Cookie',
        `dcam_access_token=${cookiesA['dcam_access_token']}; dcam_csrf_token=${cookiesA['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', cookiesA['dcam_csrf_token']!)
      .send({
        name: 'DB Custom Auditor',
        slug: 'db_custom_auditor',
        description: 'Custom role isolated to Tenant A',
        permissionKeys: ['assets:read'],
      })
      .expect(201);
    const customRoleAId = customRoleRes.body.data.id as string;

    // Cross-tenant RLS check on roles & membership_roles: Tenant B context cannot read Tenant A custom role!
    const visibleRolesInB = await runtimeTx.executeScopedVerificationTransaction(
      { userId, tenantId: tenantB.id },
      async (tx) => tx.role.findMany({ where: { id: customRoleAId } }),
    );
    expect(visibleRolesInB).toEqual([]);

    // Attempting to assign Tenant A custom role to a Tenant B membership fails via RLS WITH CHECK / guard.
    await expect(
      runtimeTx.executeScopedVerificationTransaction(
        { userId, tenantId: tenantB.id },
        async (tx) => {
          const mB = await tx.tenantMembership.findFirstOrThrow({
            where: { tenantId: tenantB.id, userId },
          });
          return tx.membershipRole.create({
            data: {
              tenantId: tenantB.id,
              membershipId: mB.id,
              roleId: customRoleAId,
            },
          });
        },
      ),
    ).rejects.toThrow();

    // Switch active tenant to Tenant B (Client Viewer): sites:create becomes 403 while assets:read stays 200!
    const switchRes = await request(server)
      .post('/api/v1/auth/tenant/switch')
      .set(
        'Cookie',
        `dcam_access_token=${cookiesA['dcam_access_token']}; dcam_csrf_token=${cookiesA['dcam_csrf_token']}`,
      )
      .set('X-CSRF-Token', cookiesA['dcam_csrf_token']!)
      .send({ tenantId: tenantB.id })
      .expect(200);
    const cookiesB = parseSetCookies(switchRes.headers['set-cookie']);

    await request(server)
      .get('/api/v1/__db-rbac-probe/assets')
      .set('Cookie', `dcam_access_token=${cookiesB['dcam_access_token']}`)
      .expect(200);
    await request(server)
      .get('/api/v1/__db-rbac-probe/sites-create')
      .set('Cookie', `dcam_access_token=${cookiesB['dcam_access_token']}`)
      .expect(403);

    // Concurrent refresh race with same refresh token: PostgreSQL FOR UPDATE allows at most 1 rotation and revokes family on reuse!
    const [r1, r2] = await Promise.all([
      request(server)
        .post('/api/v1/auth/refresh')
        .set(
          'Cookie',
          `dcam_refresh_token=${cookiesB['dcam_refresh_token']}; dcam_csrf_token=${cookiesB['dcam_csrf_token']}`,
        )
        .set('X-CSRF-Token', cookiesB['dcam_csrf_token']!),
      request(server)
        .post('/api/v1/auth/refresh')
        .set(
          'Cookie',
          `dcam_refresh_token=${cookiesB['dcam_refresh_token']}; dcam_csrf_token=${cookiesB['dcam_csrf_token']}`,
        )
        .set('X-CSRF-Token', cookiesB['dcam_csrf_token']!),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 401]);

    // Ensure non-existent random role check never bypasses RLS.
    const rawUnscopedRoles = await runtimePrisma.role.findMany({
      where: { isSystemRole: false },
    });
    expect(rawUnscopedRoles).toEqual([]);
    expect(randomUUID()).toBeDefined();
  }, 30_000);
});

import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Controller, ForbiddenException, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import { Pool } from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { isRlsPolicyViolationError, mapDatabaseError } from '../src/database/database.utils.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { TenantTransactionService } from '../src/database/tenant-transaction.service.js';
import {
  AUTH_PRINCIPAL_RESOLVER,
  type AuthPrincipalResolver,
  type AuthenticatedPrincipal,
} from '../src/security/auth-principal.contract.js';
import {
  SECURITY_AUDIT_SINK,
  type SecurityAuditEvent,
} from '../src/security/audit/security-audit.types.js';
import type { AuthorizedTenantContext } from '../src/security/context/tenant-context.types.js';
import { CurrentTenant } from '../src/security/decorators/current-tenant.decorator.js';
import { RequireAnyTenantMembership } from '../src/security/decorators/require-any-tenant-membership.decorator.js';
import { TenantMembershipService } from '../src/security/membership/tenant-membership.service.js';

function assertSafeTestDatabaseUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName.toLowerCase().includes('test')) {
    throw new Error(`Refusing to run PostgreSQL RLS tests against non-test database "${dbName}".`);
  }
  return rawUrl;
}

@Controller('__rls-verified')
@RequireAnyTenantMembership()
class RlsVerifiedApiController {
  constructor(private readonly tenantTx: TenantTransactionService) {}

  @Get('membership')
  async getOwnMembership(@CurrentTenant() tenant: AuthorizedTenantContext) {
    return this.tenantTx.withTenantContext(tenant, async (tx) => {
      const rows = await tx.tenantMembership.findMany({
        select: { id: true, tenantId: true, userId: true, status: true },
      });
      return {
        activeTenantId: tenant.tenantId,
        activeUserId: tenant.userId,
        visibleMemberships: rows,
      };
    });
  }
}

describe('PostgreSQL Row-Level Security & Least-Privilege Role Isolation (db-spec)', () => {
  let migrationPool: Pool;
  let migrationUrl: string;
  let runtimeUrl: string;
  let runtimeApp: INestApplication;
  let runtimePrisma: PrismaService;
  let runtimeTx: TenantTransactionService;
  let membershipService: TenantMembershipService;
  const auditEvents: SecurityAuditEvent[] = [];

  const createdMembershipPairs: Array<{ tenantId: string; userId: string }> = [];
  const principalLookup = new Map<string, AuthenticatedPrincipal>();

  const testPrincipalResolver: AuthPrincipalResolver = {
    async resolvePrincipal(req: Request): Promise<AuthenticatedPrincipal | null> {
      const token = req.header('x-test-auth');
      return token ? (principalLookup.get(token) ?? null) : null;
    },
  };

  async function seedMembership(params: {
    tenantId: string;
    userId: string;
    status: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
    joinedAt: Date | null;
  }): Promise<string> {
    createdMembershipPairs.push({ tenantId: params.tenantId, userId: params.userId });
    const row = await runtimeTx.executeScopedVerificationTransaction(
      { tenantId: params.tenantId, userId: params.userId },
      async (tx) =>
        tx.tenantMembership.create({
          data: {
            tenantId: params.tenantId,
            userId: params.userId,
            status: params.status,
            joinedAt: params.joinedAt,
          },
        }),
    );
    return row.id;
  }

  async function seedTenantFixture(params: {
    name: string;
    slug: string;
    status: 'ACTIVE' | 'SUSPENDED' | 'PROVISIONING' | 'ARCHIVED';
  }): Promise<{ id: string; name: string; slug: string }> {
    const id = randomUUID();
    const res = await migrationPool.query<{ id: string; name: string; slug: string }>(
      `INSERT INTO "tenants" ("id", "name", "slug", "status", "created_at", "updated_at")
       VALUES ($1, $2, $3, $4::"TenantStatus", NOW(), NOW())
       RETURNING "id", "name", "slug"`,
      [id, params.name, params.slug, params.status],
    );
    return res.rows[0]!;
  }

  async function cleanupFixtures(): Promise<void> {
    await migrationPool.query('UPDATE "tenants" SET "owner_membership_id" = NULL');
    await migrationPool.query('DELETE FROM "membership_site_assignments"');
    await migrationPool.query('DELETE FROM "facility_rows"');
    await migrationPool.query('DELETE FROM "rooms"');
    await migrationPool.query('DELETE FROM "floors"');
    await migrationPool.query('DELETE FROM "buildings"');
    await migrationPool.query('DELETE FROM "sites"');
    await migrationPool.query('DELETE FROM "organization_audit_events"');
    await migrationPool.query('DELETE FROM "organization_invitation_roles"');
    await migrationPool.query('DELETE FROM "organization_invitations"');
    await migrationPool.query('DELETE FROM "organization_settings"');
    while (createdMembershipPairs.length > 0) {
      const pair = createdMembershipPairs.pop();
      if (!pair) continue;
      await runtimeTx.executeScopedVerificationTransaction(pair, async (tx) => {
        await tx.tenantMembership.deleteMany({
          where: { tenantId: pair.tenantId, userId: pair.userId },
        });
      });
    }
    await migrationPool.query('DELETE FROM "tenants"');
    await migrationPool.query('DELETE FROM "users"');
  }

  beforeAll(async () => {
    const rawMigrationUrl =
      process.env['TEST_DATABASE_URL'] ??
      process.env['MIGRATION_DATABASE_URL'] ??
      process.env['DATABASE_URL'];
    if (!rawMigrationUrl) {
      throw new Error(
        'TEST_DATABASE_URL (or DATABASE_URL pointing to a test DB) is required for tenant-rls.db-spec.ts.',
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
        await client.query(
          'GRANT EXECUTE ON FUNCTION public.dcam_current_setting_uuid(TEXT) TO dcam_app;',
        );
        await client.query(
          'GRANT EXECUTE ON FUNCTION public.dcam_is_owner_auth_lookup() TO dcam_app;',
        );
        await client.query(
          'GRANT EXECUTE ON FUNCTION public.dcam_list_authenticated_user_memberships() TO dcam_app;',
        );
        await client.query(
          'GRANT EXECUTE ON FUNCTION public.dcam_verify_tenant_membership_in_active_tenant(UUID) TO dcam_app;',
        );
        await client.query(
          'GRANT EXECUTE ON FUNCTION public.dcam_is_owner_org_provisioning() TO dcam_app;',
        );
        await client.query(
          'GRANT EXECUTE ON FUNCTION public.dcam_check_organization_slug_available(TEXT) TO dcam_app;',
        );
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
    process.env['DATABASE_POOL_MAX'] = '2';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [RlsVerifiedApiController],
    })
      .overrideProvider(AUTH_PRINCIPAL_RESOLVER)
      .useValue(testPrincipalResolver)
      .overrideProvider(SECURITY_AUDIT_SINK)
      .useValue({
        record: (event: SecurityAuditEvent) => {
          auditEvents.push(event);
        },
      })
      .compile();

    runtimeApp = moduleRef.createNestApplication();
    configureApp(runtimeApp);
    await runtimeApp.init();

    runtimePrisma = runtimeApp.get(PrismaService);
    runtimeTx = runtimeApp.get(TenantTransactionService);
    membershipService = runtimeApp.get(TenantMembershipService);
  });

  beforeEach(async () => {
    auditEvents.length = 0;
    principalLookup.clear();
    await cleanupFixtures();
  });

  afterAll(async () => {
    if (runtimeTx && migrationPool) {
      await cleanupFixtures();
    }
    if (runtimeApp) {
      await runtimeApp.close();
    }
    if (migrationPool) {
      await migrationPool.end();
    }
  });

  it('verifies runtime role lacks superuser/BYPASSRLS/ownership and RLS is forced on tenant_memberships', async () => {
    const roleRows = await runtimePrisma.$queryRaw<
      Array<{
        current_user: string;
        rolsuper: boolean;
        rolbypassrls: boolean;
        rolcreaterole: boolean;
        rolcreatedb: boolean;
      }>
    >`
      SELECT
        current_user::text AS current_user,
        rolsuper,
        rolbypassrls,
        rolcreaterole,
        rolcreatedb
      FROM pg_roles
      WHERE rolname = current_user
    `;
    expect(roleRows).toHaveLength(1);
    expect(roleRows[0]).toMatchObject({
      current_user: 'dcam_app',
      rolsuper: false,
      rolbypassrls: false,
      rolcreaterole: false,
      rolcreatedb: false,
    });

    const tableMeta = await runtimePrisma.$queryRaw<
      Array<{
        tableowner: string;
        relrowsecurity: boolean;
        relforcerowsecurity: boolean;
      }>
    >`
      SELECT
        t.tableowner::text AS tableowner,
        c.relrowsecurity,
        c.relforcerowsecurity
      FROM pg_tables t
      JOIN pg_class c ON c.relname = t.tablename
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = t.schemaname
      WHERE t.schemaname = 'public' AND t.tablename = 'tenant_memberships'
    `;
    expect(tableMeta[0]?.tableowner).not.toBe('dcam_app');
    expect(tableMeta[0]?.relrowsecurity).toBe(true);
    expect(tableMeta[0]?.relforcerowsecurity).toBe(true);

    // Runtime role cannot disable RLS or read _prisma_migrations.
    await expect(
      runtimePrisma.$executeRawUnsafe(
        'ALTER TABLE "tenant_memberships" DISABLE ROW LEVEL SECURITY',
      ),
    ).rejects.toThrow();

    await expect(
      runtimePrisma.$queryRawUnsafe('SELECT count(*) FROM "_prisma_migrations"'),
    ).rejects.toThrow();
  });

  it('enforces complete PostgreSQL RLS read/write/update/delete isolation between Tenant A and Tenant B', async () => {
    const tenantA = await seedTenantFixture({
      name: 'Tenant Alpha',
      slug: 'tenant-alpha-rls',
      status: 'ACTIVE',
    });
    const tenantB = await seedTenantFixture({
      name: 'Tenant Beta',
      slug: 'tenant-beta-rls',
      status: 'ACTIVE',
    });

    const userA = await runtimePrisma.user.create({
      data: {
        email: 'user.a@alpha.example',
        displayName: 'User Alpha',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const userA2 = await runtimePrisma.user.create({
      data: {
        email: 'user.a2@alpha.example',
        displayName: 'User Alpha 2',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const userB = await runtimePrisma.user.create({
      data: {
        email: 'user.b@beta.example',
        displayName: 'User Beta',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });

    const membershipAId = await seedMembership({
      tenantId: tenantA.id,
      userId: userA.id,
      status: 'ACTIVE',
      joinedAt: new Date(),
    });
    const membershipA2Id = await seedMembership({
      tenantId: tenantA.id,
      userId: userA2.id,
      status: 'ACTIVE',
      joinedAt: new Date(),
    });
    const membershipBId = await seedMembership({
      tenantId: tenantB.id,
      userId: userB.id,
      status: 'ACTIVE',
      joinedAt: new Date(),
    });

    const ctxA = await membershipService.validateAndCreateContext({
      principal: { userId: userA.id, userStatus: 'ACTIVE', actorType: 'USER' },
      requestedTenantId: tenantA.id,
      correlationId: 'rls-ctx-a',
    });
    const ctxB = await membershipService.validateAndCreateContext({
      principal: { userId: userB.id, userStatus: 'ACTIVE', actorType: 'USER' },
      requestedTenantId: tenantB.id,
      correlationId: 'rls-ctx-b',
    });

    // 1 & 2. Tenant A accesses only its authorized membership record, never Tenant B or userA2.
    const visibleToA = await runtimeTx.withTenantContext(ctxA, async (tx) =>
      tx.tenantMembership.findMany(),
    );
    expect(visibleToA.map((m) => m.id)).toEqual([membershipAId]);

    // 3. Tenant B accesses only its authorized membership record, never Tenant A.
    const visibleToB = await runtimeTx.withTenantContext(ctxB, async (tx) =>
      tx.tenantMembership.findMany(),
    );
    expect(visibleToB.map((m) => m.id)).toEqual([membershipBId]);

    // 4. Queries without tenant context return 0 rows and fail INSERT.
    const withoutContextRows = await runtimePrisma.tenantMembership.findMany();
    expect(withoutContextRows).toEqual([]);

    let uncontextualizedInsertError: unknown = null;
    try {
      await runtimePrisma.tenantMembership.create({
        data: {
          tenantId: tenantA.id,
          userId: userB.id,
          status: 'ACTIVE',
          joinedAt: new Date(),
        },
      });
    } catch (err) {
      uncontextualizedInsertError = err;
    }
    expect(isRlsPolicyViolationError(uncontextualizedInsertError)).toBe(true);

    // Only user_id set (missing tenant_id) still returns 0 rows.
    const onlyUserRows = await runtimePrisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userA.id}, true)`;
      return tx.tenantMembership.findMany();
    });
    expect(onlyUserRows).toEqual([]);

    // Empty string or malformed UUID settings fail closed (0 rows, no crash).
    const emptySettingRows = await runtimePrisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT
          set_config('app.current_user_id', '', true),
          set_config('app.current_tenant_id', 'invalid-uuid', true)
      `;
      return tx.tenantMembership.findMany();
    });
    expect(emptySettingRows).toEqual([]);

    // 5. Queries with mismatched user and tenant are denied (0 rows / RLS error on write).
    const mismatchedRows = await runtimeTx.executeScopedVerificationTransaction(
      { userId: userA.id, tenantId: tenantB.id },
      async (tx) => tx.tenantMembership.findMany(),
    );
    expect(mismatchedRows).toEqual([]);

    // 6. Unauthorized INSERTs under Tenant A context for Tenant B or another user are rejected by RLS.
    await expect(
      runtimeTx.withTenantContext(ctxA, async (tx) =>
        tx.tenantMembership.create({
          data: {
            tenantId: tenantB.id,
            userId: userA.id,
            status: 'ACTIVE',
            joinedAt: new Date(),
          },
        }),
      ),
    ).rejects.toThrow(ForbiddenException);

    // 7. Unauthorized UPDATEs: cross-tenant update touches 0 rows, and reassigning tenant_id fails WITH CHECK.
    const crossUpdateCount = await runtimeTx.withTenantContext(ctxA, async (tx) =>
      tx.tenantMembership.updateMany({
        where: { id: membershipBId },
        data: { status: 'REVOKED' },
      }),
    );
    expect(crossUpdateCount.count).toBe(0);

    await expect(
      runtimeTx.withTenantContext(
        ctxA,
        async (tx) =>
          tx.$executeRaw`
          UPDATE "tenant_memberships"
          SET "tenant_id" = ${tenantB.id}::uuid
          WHERE "id" = ${membershipAId}::uuid
        `,
      ),
    ).rejects.toThrow(ForbiddenException);

    // 8. Unauthorized DELETEs: Tenant A cannot delete Tenant B's or userA2's membership.
    const crossDeleteCount = await runtimeTx.withTenantContext(ctxA, async (tx) =>
      tx.tenantMembership.deleteMany({
        where: { id: { in: [membershipBId, membershipA2Id] } },
      }),
    );
    expect(crossDeleteCount.count).toBe(0);

    const stillIntactB = await runtimeTx.withTenantContext(ctxB, async (tx) =>
      tx.tenantMembership.findUnique({ where: { id: membershipBId } }),
    );
    expect(stillIntactB?.status).toBe('ACTIVE');

    // Verify mapDatabaseError sanitizes raw PG 42501 without exposing SQL.
    try {
      await runtimePrisma.tenantMembership.create({
        data: { tenantId: tenantA.id, userId: userB.id, status: 'INVITED' },
      });
      throw new Error('Expected RLS violation');
    } catch (err) {
      const mapped = mapDatabaseError(err);
      expect(mapped).toBeInstanceOf(ForbiddenException);
      expect(JSON.stringify(mapped?.getResponse())).not.toContain('tenant_memberships');
    }
  });

  it('prevents pool leakage after rollback and isolates concurrent tenant transactions', async () => {
    const tenantA = await seedTenantFixture({
      name: 'Pool Alpha',
      slug: 'pool-alpha',
      status: 'ACTIVE',
    });
    const tenantB = await seedTenantFixture({
      name: 'Pool Beta',
      slug: 'pool-beta',
      status: 'ACTIVE',
    });

    const userA = await runtimePrisma.user.create({
      data: {
        email: 'pool.a@alpha.example',
        displayName: 'Pool User A',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const userB = await runtimePrisma.user.create({
      data: {
        email: 'pool.b@beta.example',
        displayName: 'Pool User B',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });

    await seedMembership({
      tenantId: tenantA.id,
      userId: userA.id,
      status: 'ACTIVE',
      joinedAt: new Date(),
    });
    await seedMembership({
      tenantId: tenantB.id,
      userId: userB.id,
      status: 'ACTIVE',
      joinedAt: new Date(),
    });

    const ctxA = await membershipService.validateAndCreateContext({
      principal: { userId: userA.id, userStatus: 'ACTIVE', actorType: 'USER' },
      requestedTenantId: tenantA.id,
      correlationId: 'pool-a',
    });
    const ctxB = await membershipService.validateAndCreateContext({
      principal: { userId: userB.id, userStatus: 'ACTIVE', actorType: 'USER' },
      requestedTenantId: tenantB.id,
      correlationId: 'pool-b',
    });

    // 11. Single-connection pool verifies zero leakage after rollback.
    const singlePool = new Pool({ connectionString: runtimeUrl, max: 1 });
    try {
      const client = await singlePool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [tenantA.id]);
        await client.query("SELECT set_config('app.current_user_id', $1, true)", [userA.id]);
        await client.query('ROLLBACK');

        const afterRollback = await client.query<{
          tenant_val: string | null;
          user_val: string | null;
        }>(
          "SELECT NULLIF(current_setting('app.current_tenant_id', true), '') AS tenant_val, NULLIF(current_setting('app.current_user_id', true), '') AS user_val",
        );
        expect(afterRollback.rows[0]).toEqual({ tenant_val: null, user_val: null });

        const zeroRows = await client.query('SELECT id FROM "tenant_memberships"');
        expect(zeroRows.rows).toHaveLength(0);
      } finally {
        client.release();
      }
    } finally {
      await singlePool.end();
    }

    // Also verify Prisma pool after a failed/rolled-back withTenantContext call.
    await expect(
      runtimeTx.withTenantContext(ctxA, async () => {
        throw new Error('simulated rollback');
      }),
    ).rejects.toThrow('simulated rollback');

    const postRollbackMembershipRows = await runtimePrisma.tenantMembership.findMany();
    expect(postRollbackMembershipRows).toEqual([]);

    // 12. Concurrent interleaved tenant transactions on constrained pool (poolMax: 2).
    const concurrentResults = await Promise.all(
      Array.from({ length: 8 }, (_, index) => {
        const useA = index % 2 === 0;
        const activeCtx = useA ? ctxA : ctxB;
        return runtimeTx.withTenantContext(activeCtx, async (tx) => {
          await tx.$executeRaw`SELECT pg_sleep(${useA ? 0.02 : 0.005})`;
          const settings = await tx.$queryRaw<
            Array<{ tenant_id: string | null; user_id: string | null }>
          >`
            SELECT
              current_setting('app.current_tenant_id', true) AS tenant_id,
              current_setting('app.current_user_id', true) AS user_id
          `;
          const rows = await tx.tenantMembership.findMany({
            select: { tenantId: true, userId: true },
          });
          return {
            expectedTenantId: activeCtx.tenantId,
            settingTenantId: settings[0]?.tenant_id ?? null,
            rows,
          };
        });
      }),
    );

    for (const item of concurrentResults) {
      expect(item.settingTenantId).toBe(item.expectedTenantId);
      expect(item.rows).toHaveLength(1);
      expect(item.rows[0]?.tenantId).toBe(item.expectedTenantId);
    }
  });

  it('enforces real PostgreSQL membership validation & RLS through protected NestJS HTTP endpoints', async () => {
    const tenantA = await seedTenantFixture({
      name: 'HTTP Alpha',
      slug: 'http-alpha',
      status: 'ACTIVE',
    });
    const tenantB = await seedTenantFixture({
      name: 'HTTP Beta',
      slug: 'http-beta',
      status: 'ACTIVE',
    });

    const userMulti = await runtimePrisma.user.create({
      data: {
        email: 'http.multi@dcam.example',
        displayName: 'HTTP Multi Org User',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const userRevoked = await runtimePrisma.user.create({
      data: {
        email: 'http.revoked@dcam.example',
        displayName: 'HTTP Revoked User',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });

    await seedMembership({
      tenantId: tenantA.id,
      userId: userMulti.id,
      status: 'ACTIVE',
      joinedAt: new Date(),
    });
    await seedMembership({
      tenantId: tenantB.id,
      userId: userMulti.id,
      status: 'ACTIVE',
      joinedAt: new Date(),
    });
    await seedMembership({
      tenantId: tenantA.id,
      userId: userRevoked.id,
      status: 'REVOKED',
      joinedAt: new Date(),
    });

    principalLookup.set('multi-user', {
      userId: userMulti.id,
      userStatus: 'ACTIVE',
      actorType: 'USER',
    });
    principalLookup.set('revoked-user', {
      userId: userRevoked.id,
      userStatus: 'ACTIVE',
      actorType: 'USER',
    });

    const server = runtimeApp.getHttpServer() as App;

    // Missing authentication -> 401
    await request(server).get('/api/v1/__rls-verified/membership').expect(401);

    // Revoked membership -> 403
    await request(server)
      .get('/api/v1/__rls-verified/membership')
      .set('x-test-auth', 'revoked-user')
      .set('x-tenant-id', tenantA.id)
      .expect(403);

    // Cross-tenant attempt by revoked/non-member of tenantB -> 403
    await request(server)
      .get('/api/v1/__rls-verified/membership')
      .set('x-test-auth', 'revoked-user')
      .set('x-tenant-id', tenantB.id)
      .expect(403);

    // Concurrent multi-org HTTP calls against real PostgreSQL RLS
    const [resA, resB] = await Promise.all([
      request(server)
        .get('/api/v1/__rls-verified/membership')
        .set('x-test-auth', 'multi-user')
        .set('x-tenant-id', tenantA.id)
        .expect(200),
      request(server)
        .get('/api/v1/__rls-verified/membership')
        .set('x-test-auth', 'multi-user')
        .set('x-tenant-id', tenantB.id)
        .expect(200),
    ]);

    expect(resA.body.data.activeTenantId).toBe(tenantA.id);
    expect(resA.body.data.visibleMemberships).toHaveLength(1);
    expect(resA.body.data.visibleMemberships[0].tenantId).toBe(tenantA.id);

    expect(resB.body.data.activeTenantId).toBe(tenantB.id);
    expect(resB.body.data.visibleMemberships).toHaveLength(1);
    expect(resB.body.data.visibleMemberships[0].tenantId).toBe(tenantB.id);

    expect(auditEvents).toContainEqual(
      expect.objectContaining({ eventCategory: 'AUTH_MISSING', outcome: 'DENIED' }),
    );
    expect(auditEvents).toContainEqual(
      expect.objectContaining({
        eventCategory: 'REVOKED_MEMBERSHIP_ACCESS',
        userId: userRevoked.id,
      }),
    );
    expect(auditEvents).toContainEqual(
      expect.objectContaining({
        eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
        userId: userRevoked.id,
      }),
    );
  });
});

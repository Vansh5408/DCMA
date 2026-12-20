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
      `Refusing to run PostgreSQL Floor Plans tests against non-test database "${dbName}".`,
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

describe('PostgreSQL Module 05 Floor Plans, Immutability Triggers, Optimistic Concurrency & RLS (db-spec)', () => {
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
      throw new Error(
        'TEST_DATABASE_URL (or DATABASE_URL) is required for floor-plans.db-spec.ts.',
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
          'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "tenants", "organization_settings", "users", "tenant_memberships", "user_credentials", "auth_sessions", "refresh_tokens", "password_reset_tokens", "email_verification_tokens", "roles", "role_permissions", "membership_roles", "organization_invitations", "organization_invitation_roles", "membership_site_assignments", "floor_plans", "floor_plan_versions", "floor_plan_elements" TO dcam_app;',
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
    process.env['JWT_SECRET'] = 'pg_floor_plans_integration_test_secret_at_least_32_chars';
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
      UPDATE "floor_plans" SET "published_version_id" = NULL;
      DELETE FROM "floor_plan_elements";
      ALTER TABLE "floor_plan_versions" DISABLE TRIGGER "trg_floor_plan_versions_immutable";
      DELETE FROM "floor_plan_versions";
      ALTER TABLE "floor_plan_versions" ENABLE TRIGGER "trg_floor_plan_versions_immutable";
      DELETE FROM "floor_plans";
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

  it('enforces RLS isolation, FK floor/tenant consistency, published immutability triggers, rollback, and concurrency under dcam_app', async () => {
    const server = runtimeApp.getHttpServer() as App;

    // Seed permissions match updated catalog length including floor_plans:publish and floor_plans:export
    const permissions = await runtimePrisma.permission.findMany();
    expect(permissions).toHaveLength(DCAM_PERMISSION_CATALOG.length);

    // Without active tenant context, runtime queries fail closed (0 rows)
    expect(await runtimePrisma.floorPlan.findMany()).toEqual([]);
    expect(await runtimePrisma.floorPlanVersion.findMany()).toEqual([]);
    expect(await runtimePrisma.floorPlanElement.findMany()).toEqual([]);

    const createTenantOwner = async (email: string, displayName: string, orgName: string) => {
      await request(server)
        .post('/api/v1/auth/register')
        .send({ email, password: 'PgFloorPlanPassword!123', displayName })
        .expect(201);
      const token = authEmail.getOutboxForTesting().find((m) => m.toEmail === email)!.token!;
      await request(server).post('/api/v1/auth/verify-email/confirm').send({ token }).expect(200);
      const login = await request(server)
        .post('/api/v1/auth/login')
        .send({ email, password: 'PgFloorPlanPassword!123' })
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

    const ownerA = await createTenantOwner('pg-fp-a@dcam.io', 'FP Owner A', 'Tenant Alpha FP');
    const ownerB = await createTenantOwner('pg-fp-b@dcam.io', 'FP Owner B', 'Tenant Beta FP');

    const headerA = `dcam_access_token=${encodeURIComponent(ownerA.cookies['dcam_access_token']!)}; dcam_csrf_token=${encodeURIComponent(ownerA.cookies['dcam_csrf_token']!)}`;
    const headerB = `dcam_access_token=${encodeURIComponent(ownerB.cookies['dcam_access_token']!)}; dcam_csrf_token=${encodeURIComponent(ownerB.cookies['dcam_csrf_token']!)}`;

    const siteA = await request(server)
      .post('/api/v1/sites')
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({
        name: 'Ashburn FP',
        siteCode: 'IAD-FP1',
        siteType: 'COLOCATION_DATA_CENTER',
        country: 'US',
        city: 'Ashburn',
        addressLine1: '100 Core Ave',
      })
      .expect(201);
    const bldgA = await request(server)
      .post(`/api/v1/sites/${siteA.body.data.id}/buildings`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({ name: 'Bldg 1', buildingCode: 'BLDG-1' })
      .expect(201);
    const floorA = await request(server)
      .post(`/api/v1/buildings/${bldgA.body.data.id}/floors`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({ name: 'Ground Floor', floorCode: 'FL-0', floorLevel: 0 })
      .expect(201);
    const floorAId = floorA.body.data.id as string;

    const roomA = await request(server)
      .post(`/api/v1/floors/${floorAId}/rooms`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({ name: 'Data Hall 1', roomCode: 'DH-1', roomType: 'DATA_HALL', areaSqm: '500.00' })
      .expect(201);
    const roomAId = roomA.body.data.id as string;

    const rowA = await request(server)
      .post(`/api/v1/rooms/${roomAId}/rows`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({ name: 'Row A', rowCode: 'ROW-A', orientation: 'COLD_AISLE_CONTAINMENT' })
      .expect(201);
    const rowAId = rowA.body.data.id as string;

    // Create floor plan & initial draft
    const fpRes = await request(server)
      .post(`/api/v1/floors/${floorAId}/floor-plans`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({
        name: 'Ground Master Layout',
        widthMeters: 40,
        heightMeters: 30,
        gridSizeMeters: 1,
      })
      .expect(201);
    const fpId = fpRes.body.data.id as string;
    const v1Id = fpRes.body.data.latestDraftVersionId as string;

    // Add Room + Row elements
    const createRoomEl = await request(server)
      .post(`/api/v1/floor-plan-versions/${v1Id}/elements`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({
        expectedRevision: 1,
        element: {
          elementType: 'ROOM',
          shapeType: 'RECTANGLE',
          name: 'Data Hall 1',
          roomId: roomAId,
          x: 2,
          y: 2,
          width: 20,
          height: 15,
        },
      })
      .expect(201);
    expect(createRoomEl.body.data.revision).toBe(2);

    const createRowEl = await request(server)
      .post(`/api/v1/floor-plan-versions/${v1Id}/elements`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({
        expectedRevision: 2,
        element: {
          elementType: 'ROW_OUTLINE',
          shapeType: 'RECTANGLE',
          name: 'Row A',
          rowId: rowAId,
          x: 4,
          y: 4,
          width: 10,
          height: 1.5,
        },
      })
      .expect(201);
    expect(createRowEl.body.data.revision).toBe(3);

    // Optimistic concurrency conflict: stale revision 2 fails with 409 and does NOT bump revision
    await request(server)
      .post(`/api/v1/floor-plan-versions/${v1Id}/elements`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({
        expectedRevision: 2,
        element: {
          elementType: 'COLUMN',
          shapeType: 'RECTANGLE',
          name: 'Col Stale',
          x: 30,
          y: 20,
          width: 0.6,
          height: 0.6,
        },
      })
      .expect(409);

    // Transaction rollback check: invalid bulk update (out of bounds) leaves revision at 3
    await request(server)
      .patch(`/api/v1/floor-plan-versions/${v1Id}/elements/bulk`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({
        expectedRevision: 3,
        upserts: [
          {
            elementType: 'COLUMN',
            shapeType: 'RECTANGLE',
            name: 'Invalid OOB Column',
            x: 39.8,
            y: 29.8,
            width: 1,
            height: 1,
          },
        ],
      })
      .expect(400);

    // Publish v1 at revision 3 -> succeeds and makes v1 immutable
    const pubRes = await request(server)
      .post(`/api/v1/floor-plan-versions/${v1Id}/publish`)
      .set('Cookie', headerA)
      .set('X-CSRF-Token', ownerA.cookies['dcam_csrf_token']!)
      .send({ expectedRevision: 3 })
      .expect(200);
    expect(pubRes.body.data.version.status).toBe('PUBLISHED');

    // Direct DB RLS & Trigger Immutability enforcement under dcam_app
    const ctxA = sealAuthorizedTenantContext({
      userId: ownerA.userId,
      tenantId: ownerA.orgId,
      tenantSlug: 'tenant-alpha-fp',
      tenantStatus: 'ACTIVE',
      membershipId: ownerA.membershipId,
      membershipStatus: 'ACTIVE',
      joinedAt: new Date(),
      actorType: 'USER',
      roles: ['organization_owner'],
      permissions: ['floor_plans:read', 'floor_plans:update'],
      correlationId: 'pg-fp-immutability',
    });

    // Published version elements cannot be modified or deleted even via direct Prisma tx under dcam_app
    await expect(
      runtimeTx.withTenantContext(ctxA, (tx) =>
        tx.floorPlanElement.update({
          where: { id: createRoomEl.body.data.element.id },
          data: { x: 10 },
        }),
      ),
    ).rejects.toThrow();

    await expect(
      runtimeTx.withTenantContext(ctxA, (tx) =>
        tx.floorPlanVersion.delete({ where: { id: v1Id } }),
      ),
    ).rejects.toThrow();

    await expect(
      runtimeTx.withTenantContext(ctxA, (tx) => tx.floorPlan.delete({ where: { id: fpId } })),
    ).rejects.toThrow();

    // Cross-tenant isolation: Tenant B receives 0 rows in RLS tx and 404 via HTTP
    await request(server).get(`/api/v1/floor-plans/${fpId}`).set('Cookie', headerB).expect(404);

    const ctxB = sealAuthorizedTenantContext({
      userId: ownerB.userId,
      tenantId: ownerB.orgId,
      tenantSlug: 'tenant-beta-fp',
      tenantStatus: 'ACTIVE',
      membershipId: ownerB.membershipId,
      membershipStatus: 'ACTIVE',
      joinedAt: new Date(),
      actorType: 'USER',
      roles: ['organization_owner'],
      permissions: ['floor_plans:read'],
      correlationId: 'pg-fp-cross-tenant',
    });

    await expect(
      runtimeTx.withTenantContext(ctxB, (tx) => tx.floorPlan.findMany()),
    ).resolves.toEqual([]);
    await expect(
      runtimeTx.withTenantContext(ctxB, (tx) =>
        tx.floorPlan.create({
          data: {
            id: randomUUID(),
            tenantId: ownerB.orgId,
            floorId: floorAId,
            name: 'Cross Tenant Plan',
            widthMeters: 20,
            heightMeters: 20,
          },
        }),
      ),
    ).rejects.toThrow();
  }, 30_000);
});

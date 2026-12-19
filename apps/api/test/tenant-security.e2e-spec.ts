import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Controller, Get, type INestApplication, Injectable, Query } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApiErrorResponseSchema } from '@dcam/contracts';
import type { Request } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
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
import { TenantContextService } from '../src/security/context/tenant-context.service.js';
import type { AuthorizedTenantContext } from '../src/security/context/tenant-context.types.js';
import { CurrentTenant } from '../src/security/decorators/current-tenant.decorator.js';
import { RequireAnyTenantMembership } from '../src/security/decorators/require-any-tenant-membership.decorator.js';

@Injectable()
class TestAsyncTenantService {
  constructor(private readonly tenantContextService: TenantContextService) {}

  async readAsyncContext(delayMs: number): Promise<{
    tenantId: string;
    userId: string;
    correlationId: string | undefined;
  }> {
    await delay(delayMs);
    const ctx = this.tenantContextService.getRequiredContext();
    return {
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      correlationId: this.tenantContextService.getCorrelationId(),
    };
  }
}

@Controller('__test-protected')
@RequireAnyTenantMembership()
class TestProtectedResourceController {
  constructor(private readonly asyncService: TestAsyncTenantService) {}

  @Get('context')
  async getContext(
    @CurrentTenant() tenant: AuthorizedTenantContext,
    @Query('delayMs') delayMs?: string,
  ) {
    const parsedDelay = delayMs ? Number(delayMs) : 0;
    const fromAls = await this.asyncService.readAsyncContext(
      Number.isFinite(parsedDelay) ? parsedDelay : 0,
    );
    return {
      decoratorTenantId: tenant.tenantId,
      decoratorUserId: tenant.userId,
      tenantSlug: tenant.tenantSlug,
      alsTenantId: fromAls.tenantId,
      alsUserId: fromAls.userId,
      correlationId: fromAls.correlationId,
    };
  }

  @Get('rls-error-leak-check')
  async triggerRawRlsError(): Promise<never> {
    throw {
      code: 'P2010',
      message: 'Raw SQL error: SELECT * FROM tenant_memberships WHERE secret = 1',
      meta: {
        driverAdapterError: {
          cause: {
            kind: 'postgres',
            code: '42501',
            message: 'new row violates row-level security policy for table "tenant_memberships"',
          },
        },
      },
    };
  }
}

describe('API Tenant Security Guard, Context Propagation & Fail-Closed Enforcement (e2e)', () => {
  describe('Default Unconfigured AuthPrincipalResolver (Fail-Closed Production Pipeline)', () => {
    let app: INestApplication;

    beforeAll(async () => {
      process.env['NODE_ENV'] = 'test';
      delete process.env['DATABASE_URL'];

      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
        controllers: [TestProtectedResourceController],
        providers: [TestAsyncTenantService],
      }).compile();

      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
    });

    afterAll(async () => {
      if (app) {
        await app.close();
      }
    });

    it('rejects requests to protected endpoints even when untrusted tenant/user headers are supplied', async () => {
      const server = app.getHttpServer() as App;
      const response = await request(server)
        .get('/api/v1/__test-protected/context')
        .set('x-tenant-id', randomUUID())
        .set('x-user-id', randomUUID())
        .set('authorization', 'Bearer forged-unverified-token')
        .expect(401);

      const parsed = ApiErrorResponseSchema.safeParse(response.body);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.error.code).toBe('UNAUTHORIZED');
      }
    });

    it('keeps @PublicEndpoint() health route accessible without authentication', async () => {
      const server = app.getHttpServer() as App;
      await request(server).get('/api/v1/health').expect(200);
    });
  });

  describe('Controlled AuthenticatedPrincipal Fixture & Membership Enforcement', () => {
    let app: INestApplication;
    const auditEvents: SecurityAuditEvent[] = [];

    const tenantA = randomUUID();
    const tenantB = randomUUID();
    const unknownTenant = randomUUID();
    const userMultiOrg = randomUUID();
    const userSingleOrg = randomUUID();
    const userSuspendedMember = randomUUID();
    const userRevokedMember = randomUUID();

    interface FixtureRecord {
      id: string;
      tenantId: string;
      userId: string;
      status: 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
      joinedAt: Date | null;
      tenant: { id: string; slug: string; status: 'ACTIVE' };
      user: { id: string; status: 'ACTIVE' };
    }

    const fixtures: FixtureRecord[] = [
      {
        id: randomUUID(),
        tenantId: tenantA,
        userId: userMultiOrg,
        status: 'ACTIVE',
        joinedAt: new Date(),
        tenant: { id: tenantA, slug: 'org-alpha', status: 'ACTIVE' },
        user: { id: userMultiOrg, status: 'ACTIVE' },
      },
      {
        id: randomUUID(),
        tenantId: tenantB,
        userId: userMultiOrg,
        status: 'ACTIVE',
        joinedAt: new Date(),
        tenant: { id: tenantB, slug: 'org-beta', status: 'ACTIVE' },
        user: { id: userMultiOrg, status: 'ACTIVE' },
      },
      {
        id: randomUUID(),
        tenantId: tenantA,
        userId: userSingleOrg,
        status: 'ACTIVE',
        joinedAt: new Date(),
        tenant: { id: tenantA, slug: 'org-alpha', status: 'ACTIVE' },
        user: { id: userSingleOrg, status: 'ACTIVE' },
      },
      {
        id: randomUUID(),
        tenantId: tenantA,
        userId: userSuspendedMember,
        status: 'SUSPENDED',
        joinedAt: new Date(),
        tenant: { id: tenantA, slug: 'org-alpha', status: 'ACTIVE' },
        user: { id: userSuspendedMember, status: 'ACTIVE' },
      },
      {
        id: randomUUID(),
        tenantId: tenantA,
        userId: userRevokedMember,
        status: 'REVOKED',
        joinedAt: new Date(),
        tenant: { id: tenantA, slug: 'org-alpha', status: 'ACTIVE' },
        user: { id: userRevokedMember, status: 'ACTIVE' },
      },
    ];

    const knownTenants = new Set<string>([tenantA, tenantB]);

    const fixturePrincipals = new Map<string, AuthenticatedPrincipal>([
      ['token-multi-org', { userId: userMultiOrg, userStatus: 'ACTIVE', actorType: 'USER' }],
      [
        'token-single-pinned',
        {
          userId: userSingleOrg,
          userStatus: 'ACTIVE',
          actorType: 'API_KEY',
          sessionTenantId: tenantA,
        },
      ],
      ['token-single-unpinned', { userId: userSingleOrg, userStatus: 'ACTIVE', actorType: 'USER' }],
      ['token-suspended', { userId: userSuspendedMember, userStatus: 'ACTIVE', actorType: 'USER' }],
      ['token-revoked', { userId: userRevokedMember, userStatus: 'ACTIVE', actorType: 'USER' }],
    ]);

    const testPrincipalResolver: AuthPrincipalResolver = {
      async resolvePrincipal(req: Request): Promise<AuthenticatedPrincipal | null> {
        const auth = req.header('x-test-auth');
        if (!auth) {
          return null;
        }
        return fixturePrincipals.get(auth) ?? null;
      },
    };

    beforeAll(async () => {
      process.env['NODE_ENV'] = 'test';
      delete process.env['DATABASE_URL'];

      const mockTenantTx = {
        executeScopedVerificationTransaction: async (
          params: { userId: string; tenantId: string },
          cb: (tx: unknown) => Promise<unknown>,
        ) => {
          const tx = {
            tenantMembership: {
              findMany: async () =>
                fixtures.filter(
                  (f) => f.userId === params.userId && f.tenantId === params.tenantId,
                ),
            },
            tenant: {
              findUnique: async () =>
                knownTenants.has(params.tenantId) ? { id: params.tenantId } : null,
            },
          };
          return cb(tx);
        },
      };

      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
        controllers: [TestProtectedResourceController],
        providers: [TestAsyncTenantService],
      })
        .overrideProvider(AUTH_PRINCIPAL_RESOLVER)
        .useValue(testPrincipalResolver)
        .overrideProvider(TenantTransactionService)
        .useValue(mockTenantTx)
        .overrideProvider(SECURITY_AUDIT_SINK)
        .useValue({
          record: (event: SecurityAuditEvent) => {
            auditEvents.push(event);
          },
        })
        .compile();

      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
    });

    beforeEach(() => {
      auditEvents.length = 0;
    });

    afterAll(async () => {
      if (app) {
        await app.close();
      }
    });

    it('rejects unauthenticated access with 401 and records AUTH_MISSING', async () => {
      const server = app.getHttpServer() as App;
      await request(server).get('/api/v1/__test-protected/context').expect(401);

      expect(auditEvents).toContainEqual(
        expect.objectContaining({
          eventCategory: 'AUTH_MISSING',
          outcome: 'DENIED',
        }),
      );
    });

    it('rejects missing tenant context when session has no pinned tenant and x-tenant-id is absent', async () => {
      const server = app.getHttpServer() as App;
      await request(server)
        .get('/api/v1/__test-protected/context')
        .set('x-test-auth', 'token-multi-org')
        .expect(403);

      expect(auditEvents).toContainEqual(
        expect.objectContaining({
          eventCategory: 'TENANT_CONTEXT_MISSING',
          userId: userMultiOrg,
        }),
      );
    });

    it('rejects invalid or empty x-tenant-id headers with 400 VALIDATION_ERROR', async () => {
      const server = app.getHttpServer() as App;
      await request(server)
        .get('/api/v1/__test-protected/context')
        .set('x-test-auth', 'token-multi-org')
        .set('x-tenant-id', 'not-a-uuid')
        .expect(400);

      await request(server)
        .get('/api/v1/__test-protected/context')
        .set('x-test-auth', 'token-multi-org')
        .set('x-tenant-id', '')
        .expect(400);
    });

    it('rejects cross-tenant access and pinned session-tenant override with 403', async () => {
      const server = app.getHttpServer() as App;

      const crossRes = await request(server)
        .get('/api/v1/__test-protected/context')
        .set('x-test-auth', 'token-single-unpinned')
        .set('x-tenant-id', tenantB)
        .expect(403);

      const unknownRes = await request(server)
        .get('/api/v1/__test-protected/context')
        .set('x-test-auth', 'token-single-unpinned')
        .set('x-tenant-id', unknownTenant)
        .expect(403);

      // Identical external error message prevents tenant ID enumeration.
      expect(crossRes.body.error.message).toBe(unknownRes.body.error.message);

      // Pinned session/API key for tenantA cannot switch to tenantB via header.
      await request(server)
        .get('/api/v1/__test-protected/context')
        .set('x-test-auth', 'token-single-pinned')
        .set('x-tenant-id', tenantB)
        .expect(403);
    });

    it('rejects suspended and revoked memberships', async () => {
      const server = app.getHttpServer() as App;

      await request(server)
        .get('/api/v1/__test-protected/context')
        .set('x-test-auth', 'token-suspended')
        .set('x-tenant-id', tenantA)
        .expect(403);

      expect(auditEvents).toContainEqual(
        expect.objectContaining({
          eventCategory: 'INACTIVE_MEMBERSHIP_ACCESS',
          userId: userSuspendedMember,
        }),
      );

      auditEvents.length = 0;

      await request(server)
        .get('/api/v1/__test-protected/context')
        .set('x-test-auth', 'token-revoked')
        .set('x-tenant-id', tenantA)
        .expect(403);

      expect(auditEvents).toContainEqual(
        expect.objectContaining({
          eventCategory: 'REVOKED_MEMBERSHIP_ACCESS',
          userId: userRevokedMember,
        }),
      );
    });

    it('isolates concurrent multi-tenant HTTP requests end-to-end across AsyncLocalStorage', async () => {
      const server = app.getHttpServer() as App;

      const [resA, resB] = await Promise.all([
        request(server)
          .get('/api/v1/__test-protected/context?delayMs=25')
          .set('x-request-id', 'req-concurrent-a')
          .set('x-test-auth', 'token-multi-org')
          .set('x-tenant-id', tenantA)
          .expect(200),
        request(server)
          .get('/api/v1/__test-protected/context?delayMs=5')
          .set('x-request-id', 'req-concurrent-b')
          .set('x-test-auth', 'token-multi-org')
          .set('x-tenant-id', tenantB)
          .expect(200),
      ]);

      expect(resA.body.data).toEqual({
        decoratorTenantId: tenantA,
        decoratorUserId: userMultiOrg,
        tenantSlug: 'org-alpha',
        alsTenantId: tenantA,
        alsUserId: userMultiOrg,
        correlationId: 'req-concurrent-a',
      });

      expect(resB.body.data).toEqual({
        decoratorTenantId: tenantB,
        decoratorUserId: userMultiOrg,
        tenantSlug: 'org-beta',
        alsTenantId: tenantB,
        alsUserId: userMultiOrg,
        correlationId: 'req-concurrent-b',
      });
    });

    it('sanitizes PostgreSQL 42501 RLS violations without exposing SQL or policy internals', async () => {
      const server = app.getHttpServer() as App;

      const response = await request(server)
        .get('/api/v1/__test-protected/rls-error-leak-check')
        .set('x-test-auth', 'token-single-pinned')
        .expect(403);

      expect(response.body.error.code).toBe('FORBIDDEN');
      expect(response.body.error.message).toBe('Operation denied by database security policy.');
      expect(JSON.stringify(response.body)).not.toContain('tenant_memberships');
      expect(JSON.stringify(response.body)).not.toContain('SELECT');
    });
  });
});

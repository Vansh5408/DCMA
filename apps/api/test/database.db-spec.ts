import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { normalizeEmail, normalizeTenantSlug } from '../src/database/database.utils.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { TenantTransactionService } from '../src/database/tenant-transaction.service.js';

function getIsolatedTestDatabaseUrl(): string {
  const url =
    process.env['TEST_DATABASE_URL'] ??
    process.env['MIGRATION_DATABASE_URL'] ??
    process.env['DATABASE_URL'];
  if (!url) {
    throw new Error(
      'TEST_DATABASE_URL (or DATABASE_URL pointing to a test database) is required for test:db.',
    );
  }

  const parsed = new URL(url);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName.toLowerCase().includes('test')) {
    throw new Error(
      `Refusing to run destructive test assertions against non-test database "${dbName}".`,
    );
  }
  return url;
}

describe('PostgreSQL Schema Integrity, Migrations & Reliability (db-spec)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantTx: TenantTransactionService;
  let databaseUrl: string;
  const createdMemberships: Array<{ tenantId: string; userId: string }> = [];

  async function cleanupFixtures(): Promise<void> {
    while (createdMemberships.length > 0) {
      const pair = createdMemberships.pop();
      if (!pair) continue;
      await tenantTx.executeScopedVerificationTransaction(pair, async (tx) => {
        await tx.tenantMembership.deleteMany({
          where: { tenantId: pair.tenantId, userId: pair.userId },
        });
      });
    }
    await prisma.tenant.deleteMany();
    await prisma.user.deleteMany();
  }

  beforeAll(async () => {
    databaseUrl = getIsolatedTestDatabaseUrl();
    process.env['NODE_ENV'] = 'test';
    process.env['DATABASE_URL'] = databaseUrl;

    const apiRoot = process.cwd();
    const prismaBin = resolve(
      apiRoot,
      'node_modules',
      '.bin',
      process.platform === 'win32' ? 'prisma.cmd' : 'prisma',
    );

    execFileSync(prismaBin, ['migrate', 'deploy'], {
      cwd: apiRoot,
      env: { ...process.env, DATABASE_URL: databaseUrl, MIGRATION_DATABASE_URL: databaseUrl },
      stdio: 'pipe',
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    tenantTx = app.get(TenantTransactionService);
  });

  beforeEach(async () => {
    await cleanupFixtures();
  });

  afterEach(async () => {
    await cleanupFixtures();
  });

  afterAll(async () => {
    if (prisma && tenantTx) {
      await cleanupFixtures();
    }
    if (app) {
      await app.close();
    }
  });

  it('verifies PostgreSQL connectivity and /api/v1/health/ready returns 200', async () => {
    const health = await prisma.checkHealth();
    expect(health.state).toBe('healthy');

    const server = app.getHttpServer() as App;
    const response = await request(server).get('/api/v1/health/ready').expect(200);
    expect(response.body.data.ready).toBe(true);
  });

  it('creates Tenant, User, and TenantMembership under RLS and enforces uniqueness & FK integrity', async () => {
    const tenant = await prisma.tenant.create({
      data: {
        name: 'Equinix Core Ops',
        slug: normalizeTenantSlug('  Equinix-Core-Ops '),
        status: 'ACTIVE',
      },
    });

    const user = await prisma.user.create({
      data: {
        email: normalizeEmail('  Admin.Ops@DCAM.io '),
        displayName: 'Admin Ops',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });

    const membership = await tenantTx.executeScopedVerificationTransaction(
      { userId: user.id, tenantId: tenant.id },
      async (tx) =>
        tx.tenantMembership.create({
          data: {
            tenantId: tenant.id,
            userId: user.id,
            status: 'ACTIVE',
            joinedAt: new Date(),
          },
        }),
    );
    createdMemberships.push({ tenantId: tenant.id, userId: user.id });

    expect(membership.tenantId).toBe(tenant.id);
    expect(membership.userId).toBe(user.id);

    // Duplicate tenant slug rejected (P2002)
    await expect(
      prisma.tenant.create({
        data: { name: 'Duplicate Slug Org', slug: 'equinix-core-ops' },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    // Duplicate normalized email rejected (P2002)
    await expect(
      prisma.user.create({
        data: { email: normalizeEmail('ADMIN.OPS@dcam.io'), displayName: 'Dup User' },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    // Duplicate membership rejected (P2002)
    await expect(
      tenantTx.executeScopedVerificationTransaction(
        { userId: user.id, tenantId: tenant.id },
        async (tx) =>
          tx.tenantMembership.create({
            data: { tenantId: tenant.id, userId: user.id, status: 'INVITED' },
          }),
      ),
    ).rejects.toMatchObject({ code: 'P2002' });

    // Foreign key enforcement for non-existent tenant/user (P2003)
    const nonExistentTenantId = randomUUID();
    await expect(
      tenantTx.executeScopedVerificationTransaction(
        { userId: user.id, tenantId: nonExistentTenantId },
        async (tx) =>
          tx.tenantMembership.create({
            data: { tenantId: nonExistentTenantId, userId: user.id, status: 'INVITED' },
          }),
      ),
    ).rejects.toMatchObject({ code: 'P2003' });

    // Restrict delete prevents deleting tenant while membership exists (P2003)
    await expect(prisma.tenant.delete({ where: { id: tenant.id } })).rejects.toMatchObject({
      code: 'P2003',
    });
  });

  it('enforces PostgreSQL CHECK constraints against raw un-normalized inserts', async () => {
    await expect(
      prisma.$executeRaw`
        INSERT INTO tenants (id, name, slug, status, updated_at)
        VALUES (${randomUUID()}::uuid, 'Bad Slug', 'INVALID_SLUG', 'ACTIVE', now())
      `,
    ).rejects.toThrow();

    await expect(
      prisma.$executeRaw`
        INSERT INTO users (id, email, display_name, status, updated_at)
        VALUES (${randomUUID()}::uuid, 'Upper@Example.com', 'Upper User', 'ACTIVE', now())
      `,
    ).rejects.toThrow();
  });

  it('rolls back entire transaction when an operation fails mid-transaction', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.tenant.create({
          data: { name: 'Atomic Org', slug: 'atomic-org-rollback' },
        });
        throw new Error('Simulated mid-transaction failure');
      }),
    ).rejects.toThrow('Simulated mid-transaction failure');

    const count = await prisma.tenant.count({ where: { slug: 'atomic-org-rollback' } });
    expect(count).toBe(0);
  });
});

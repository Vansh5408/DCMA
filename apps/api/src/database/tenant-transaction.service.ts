import { AsyncLocalStorage } from 'node:async_hooks';
import { ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { ERROR_CODES } from '@dcam/contracts';
import type { Prisma } from '../generated/prisma/client.js';
import { SecurityAuditService } from '../security/audit/security-audit.service.js';
import {
  CrossTenantTransactionConflictException,
  InvalidTenantSelectionException,
  TenantContextMissingException,
} from '../security/context/tenant-context.exceptions.js';
import {
  type AuthorizedTenantContext,
  isAuthorizedTenantContext,
  isValidUuid,
} from '../security/context/tenant-context.types.js';
import { isRlsPolicyViolationError } from './database.utils.js';
import { PrismaService } from './prisma.service.js';
import { PG_SESSION_SETTINGS } from './rls.constants.js';

export type PrismaTransactionClient = Prisma.TransactionClient;

export interface TenantTransactionOptions {
  readonly isolationLevel?: Prisma.TransactionIsolationLevel;
  readonly maxWaitMs?: number;
  readonly timeoutMs?: number;
}

export interface ScopedVerificationParams {
  readonly userId: string;
  readonly tenantId: string;
  readonly correlationId?: string;
}

interface ActiveTenantTransaction {
  readonly tenantId: string;
  readonly userId: string;
  readonly tx: PrismaTransactionClient;
  readonly depth: number;
  readonly isolationLevel?: Prisma.TransactionIsolationLevel;
}

/**
 * Executes database operations strictly inside a PostgreSQL transaction bound to verified
 * transaction-local RLS session settings (`app.current_user_id`, `app.current_tenant_id`).
 */
@Injectable()
export class TenantTransactionService {
  private readonly activeTxStorage = new AsyncLocalStorage<ActiveTenantTransaction>();

  constructor(
    private readonly prismaService: PrismaService,
    @Optional() private readonly securityAudit?: SecurityAuditService,
  ) {}

  /**
   * Primary tenant-scoped transaction wrapper requiring a membership-verified AuthorizedTenantContext.
   */
  async withTenantContext<T>(
    context: AuthorizedTenantContext,
    callback: (tx: PrismaTransactionClient) => Promise<T>,
    options?: TenantTransactionOptions,
  ): Promise<T> {
    if (!isAuthorizedTenantContext(context)) {
      await this.securityAudit?.record({
        eventCategory: 'AUTHORIZATION_FAILURE',
        outcome: 'DENIED',
        reasonCode: 'INVALID_OR_UNSEALED_TENANT_CONTEXT',
      });

      if (context === null || context === undefined) {
        throw new TenantContextMissingException();
      }
      throw new InvalidTenantSelectionException('Invalid or unverified tenant context.');
    }

    return this.executeInScopedTransaction(
      {
        userId: context.userId,
        tenantId: context.tenantId,
        correlationId: context.correlationId,
      },
      callback,
      options,
    );
  }

  /**
   * Alias aligned with DCAM coding standards (`runInTenantTx`).
   */
  async runInTenantTx<T>(
    context: AuthorizedTenantContext,
    callback: (tx: PrismaTransactionClient) => Promise<T>,
    options?: TenantTransactionOptions,
  ): Promise<T> {
    return this.withTenantContext(context, callback, options);
  }

  /**
   * Executes a transaction with explicit transaction-local user/tenant GUC variables.
   * Intended for membership validation before an AuthorizedTenantContext is sealed and for RLS verification tests.
   */
  async executeScopedVerificationTransaction<T>(
    params: ScopedVerificationParams,
    callback: (tx: PrismaTransactionClient) => Promise<T>,
    options?: TenantTransactionOptions,
  ): Promise<T> {
    if (!isValidUuid(params.userId) || !isValidUuid(params.tenantId)) {
      await this.securityAudit?.record({
        eventCategory: 'INVALID_TENANT_SELECTION',
        outcome: 'DENIED',
        reasonCode: 'INVALID_UUID_IN_TX_CONTEXT',
        correlationId: params.correlationId,
        userId: isValidUuid(params.userId) ? params.userId : null,
        requestedTenantId: isValidUuid(params.tenantId) ? params.tenantId : null,
      });
      throw new InvalidTenantSelectionException(
        'Both valid userId and tenantId UUIDs are required for a tenant transaction.',
      );
    }

    return this.executeInScopedTransaction(
      {
        userId: params.userId.toLowerCase(),
        tenantId: params.tenantId.toLowerCase(),
        correlationId: params.correlationId,
      },
      callback,
      options,
    );
  }

  isInActiveTransaction(): boolean {
    return this.activeTxStorage.getStore() !== undefined;
  }

  getActiveTransactionScope(): { tenantId: string; userId: string; depth: number } | undefined {
    const active = this.activeTxStorage.getStore();
    if (!active) {
      return undefined;
    }
    return {
      tenantId: active.tenantId,
      userId: active.userId,
      depth: active.depth,
    };
  }

  private async executeInScopedTransaction<T>(
    scope: { userId: string; tenantId: string; correlationId?: string },
    callback: (tx: PrismaTransactionClient) => Promise<T>,
    options?: TenantTransactionOptions,
  ): Promise<T> {
    const existing = this.activeTxStorage.getStore();
    if (existing) {
      if (existing.tenantId !== scope.tenantId || existing.userId !== scope.userId) {
        await this.securityAudit?.record({
          eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
          outcome: 'DENIED',
          reasonCode: 'CROSS_TENANT_NESTED_TRANSACTION_CONFLICT',
          correlationId: scope.correlationId,
          userId: existing.userId,
          tenantId: existing.tenantId,
          requestedTenantId: scope.tenantId,
        });
        throw new CrossTenantTransactionConflictException();
      }

      if (options?.isolationLevel && options.isolationLevel !== existing.isolationLevel) {
        throw new CrossTenantTransactionConflictException(
          'Nested tenant transaction cannot change isolation level mid-transaction.',
        );
      }

      return this.activeTxStorage.run(
        {
          ...existing,
          depth: existing.depth + 1,
        },
        () => callback(existing.tx),
      );
    }

    this.prismaService.ensureConfigured();

    try {
      return await this.prismaService.$transaction(
        async (tx) => {
          // Always use transaction-local `set_config(..., true)` with parameterized values so pooled
          // connections never retain tenant context after COMMIT or ROLLBACK.
          await tx.$executeRaw`
            SELECT
              set_config(${PG_SESSION_SETTINGS.CURRENT_USER_ID}, ${scope.userId}, true),
              set_config(${PG_SESSION_SETTINGS.CURRENT_TENANT_ID}, ${scope.tenantId}, true)
          `;

          return this.activeTxStorage.run(
            {
              tenantId: scope.tenantId,
              userId: scope.userId,
              tx,
              depth: 1,
              isolationLevel: options?.isolationLevel,
            },
            () => callback(tx),
          );
        },
        {
          ...(options?.isolationLevel ? { isolationLevel: options.isolationLevel } : {}),
          ...(options?.maxWaitMs !== undefined ? { maxWait: options.maxWaitMs } : {}),
          ...(options?.timeoutMs !== undefined ? { timeout: options.timeoutMs } : {}),
        },
      );
    } catch (error) {
      if (isRlsPolicyViolationError(error)) {
        await this.securityAudit?.record({
          eventCategory: 'RLS_POLICY_VIOLATION',
          outcome: 'DENIED',
          reasonCode: 'POSTGRES_RLS_POLICY_VIOLATION',
          correlationId: scope.correlationId,
          userId: scope.userId,
          tenantId: scope.tenantId,
        });
        throw new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message: 'Operation denied by database security policy.',
        });
      }
      throw error;
    }
  }
}

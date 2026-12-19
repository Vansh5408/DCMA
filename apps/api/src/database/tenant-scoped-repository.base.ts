import { NotFoundException } from '@nestjs/common';
import { ERROR_CODES } from '@dcam/contracts';
import type { SecurityAuditService } from '../security/audit/security-audit.service.js';
import { TenantOwnershipViolationException } from '../security/context/tenant-context.exceptions.js';
import type { AuthorizedTenantContext } from '../security/context/tenant-context.types.js';
import type {
  PrismaTransactionClient,
  TenantTransactionOptions,
  TenantTransactionService,
} from './tenant-transaction.service.js';

export interface TenantOwnedRecord {
  readonly tenantId: string;
}

/**
 * Reusable repository base enforcing tenant-scoped transactions, tenant-bound filters,
 * cross-tenant FK verification, and immutable tenant ownership on updates for future DCAM modules
 * (Sites, Racks, Assets, Clients, Cables, Maintenance).
 */
export abstract class TenantScopedRepositoryBase {
  protected constructor(
    protected readonly tenantTx: TenantTransactionService,
    protected readonly securityAudit?: SecurityAuditService,
  ) {}

  protected executeInTenantTx<T>(
    context: AuthorizedTenantContext,
    work: (tx: PrismaTransactionClient) => Promise<T>,
    options?: TenantTransactionOptions,
  ): Promise<T> {
    return this.tenantTx.withTenantContext(context, work, options);
  }

  /**
   * Enforces explicit `tenantId` predicate in application queries alongside PostgreSQL RLS.
   * Rejects any caller-supplied `where.tenantId` that conflicts with the authorized tenant.
   */
  protected scopeWhere<TWhere extends Record<string, unknown>>(
    context: AuthorizedTenantContext,
    where?: TWhere,
  ): TWhere & { tenantId: string } {
    if (where && 'tenantId' in where && where['tenantId'] !== undefined) {
      if (where['tenantId'] !== context.tenantId) {
        void this.securityAudit?.record({
          eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
          outcome: 'DENIED',
          reasonCode: 'REPOSITORY_WHERE_TENANT_MISMATCH',
          correlationId: context.correlationId,
          userId: context.userId,
          tenantId: context.tenantId,
          requestedTenantId:
            typeof where['tenantId'] === 'string' ? where['tenantId'] : '[NON_STRING]',
        });
        throw new TenantOwnershipViolationException();
      }
    }

    return {
      ...(where ?? ({} as TWhere)),
      tenantId: context.tenantId,
    };
  }

  /**
   * Binds `tenantId` strictly from the verified AuthorizedTenantContext during creation.
   * Rejects any caller-provided conflicting `tenantId` field.
   */
  protected bindCreateData<TData extends Record<string, unknown>>(
    context: AuthorizedTenantContext,
    data: TData,
  ): Omit<TData, 'tenantId'> & { tenantId: string } {
    if (
      'tenantId' in data &&
      data['tenantId'] !== undefined &&
      data['tenantId'] !== context.tenantId
    ) {
      void this.securityAudit?.record({
        eventCategory: 'TENANT_OWNERSHIP_VIOLATION',
        outcome: 'DENIED',
        reasonCode: 'CREATE_PAYLOAD_TENANT_OVERRIDE_ATTEMPT',
        correlationId: context.correlationId,
        userId: context.userId,
        tenantId: context.tenantId,
        requestedTenantId: typeof data['tenantId'] === 'string' ? data['tenantId'] : '[NON_STRING]',
      });
      throw new TenantOwnershipViolationException(
        'Cannot create a record under a different tenant.',
      );
    }

    const sanitized = { ...data };
    delete sanitized['tenantId'];
    return {
      ...(sanitized as Omit<TData, 'tenantId'>),
      tenantId: context.tenantId,
    };
  }

  /**
   * Prevents ordinary updates from reassigning or stripping tenant ownership.
   */
  protected sanitizeUpdateData<TData extends Record<string, unknown>>(
    context: AuthorizedTenantContext,
    data: TData,
  ): Omit<TData, 'tenantId'> {
    if ('tenantId' in data && data['tenantId'] !== undefined) {
      if (data['tenantId'] !== context.tenantId) {
        void this.securityAudit?.record({
          eventCategory: 'TENANT_OWNERSHIP_VIOLATION',
          outcome: 'DENIED',
          reasonCode: 'TENANT_ID_REASSIGNMENT_ATTEMPT',
          correlationId: context.correlationId,
          userId: context.userId,
          tenantId: context.tenantId,
          requestedTenantId:
            typeof data['tenantId'] === 'string' ? data['tenantId'] : '[NON_STRING]',
        });
        throw new TenantOwnershipViolationException('Tenant ownership cannot be reassigned.');
      }
    }

    const sanitized = { ...data };
    delete sanitized['tenantId'];
    return sanitized as Omit<TData, 'tenantId'>;
  }

  /**
   * Verifies a loaded record exists and belongs to the active authorized tenant before returning it.
   */
  protected assertBelongsToTenant<TRecord extends TenantOwnedRecord>(
    context: AuthorizedTenantContext,
    record: TRecord | null | undefined,
    resourceName = 'Resource',
  ): TRecord {
    if (!record) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: `${resourceName} was not found.`,
      });
    }

    if (record.tenantId !== context.tenantId) {
      void this.securityAudit?.record({
        eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
        outcome: 'DENIED',
        reasonCode: 'CROSS_TENANT_ENTITY_ACCESS_DETECTED',
        correlationId: context.correlationId,
        userId: context.userId,
        tenantId: context.tenantId,
        requestedTenantId: record.tenantId,
        resource: resourceName,
      });
      throw new TenantOwnershipViolationException();
    }

    return record;
  }

  /**
   * Validates that a referenced parent/peer foreign key record belongs to the same active tenant.
   */
  protected async assertRelatedRecordInTenant<TRecord extends TenantOwnedRecord>(
    context: AuthorizedTenantContext,
    lookup: () => Promise<TRecord | null | undefined>,
    relationName = 'Referenced resource',
  ): Promise<TRecord> {
    const related = await lookup();
    return this.assertBelongsToTenant(context, related, relationName);
  }
}

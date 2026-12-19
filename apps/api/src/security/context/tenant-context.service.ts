import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';
import {
  CrossTenantTransactionConflictException,
  InvalidTenantSelectionException,
  TenantContextMissingException,
} from './tenant-context.exceptions.js';
import { type AuthorizedTenantContext, isAuthorizedTenantContext } from './tenant-context.types.js';

interface RequestScopeStore {
  readonly correlationId: string;
  authorizedContext: AuthorizedTenantContext | null;
  sealed: boolean;
}

/**
 * Propagates immutable, validated tenant context across async/await boundaries via AsyncLocalStorage.
 */
@Injectable()
export class TenantContextService {
  private readonly storage = new AsyncLocalStorage<RequestScopeStore>();

  runRequestScope<T>(correlationId: string, fn: () => T): T {
    const store: RequestScopeStore = {
      correlationId: correlationId.trim() || 'unknown',
      authorizedContext: null,
      sealed: false,
    };
    return this.storage.run(store, fn);
  }

  bindRequestContext(context: AuthorizedTenantContext): void {
    if (!isAuthorizedTenantContext(context)) {
      throw new InvalidTenantSelectionException('Invalid or unverified tenant context.');
    }

    const store = this.storage.getStore();
    if (!store) {
      throw new TenantContextMissingException(
        'Request context scope has not been initialized for this operation.',
      );
    }

    if (store.sealed) {
      if (
        store.authorizedContext &&
        store.authorizedContext.tenantId === context.tenantId &&
        store.authorizedContext.userId === context.userId
      ) {
        return;
      }
      throw new CrossTenantTransactionConflictException(
        'Tenant context is already sealed for the active request.',
      );
    }

    store.authorizedContext = context;
    store.sealed = true;
  }

  runWithContext<T>(context: AuthorizedTenantContext, fn: () => T): T {
    if (!isAuthorizedTenantContext(context)) {
      throw new InvalidTenantSelectionException('Invalid or unverified tenant context.');
    }

    const current = this.getContext();
    if (current && (current.tenantId !== context.tenantId || current.userId !== context.userId)) {
      throw new CrossTenantTransactionConflictException();
    }

    const store: RequestScopeStore = {
      correlationId: context.correlationId,
      authorizedContext: context,
      sealed: true,
    };
    return this.storage.run(store, fn);
  }

  getContext(): AuthorizedTenantContext | undefined {
    const store = this.storage.getStore();
    if (!store || !store.sealed || !store.authorizedContext) {
      return undefined;
    }
    return isAuthorizedTenantContext(store.authorizedContext) ? store.authorizedContext : undefined;
  }

  getRequiredContext(): AuthorizedTenantContext {
    const context = this.getContext();
    if (!context) {
      throw new TenantContextMissingException();
    }
    return context;
  }

  hasContext(): boolean {
    return this.getContext() !== undefined;
  }

  getTenantId(): string {
    return this.getRequiredContext().tenantId;
  }

  getUserId(): string {
    return this.getRequiredContext().userId;
  }

  getCorrelationId(): string | undefined {
    return this.storage.getStore()?.correlationId;
  }
}

import type { MembershipStatus, TenantStatus } from '../../generated/prisma/enums.js';
import type { AuthActorType } from '../auth-principal.contract.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

/**
 * Immutable, membership-verified tenant authorization context propagated across async boundaries.
 */
export interface AuthorizedTenantContext {
  readonly userId: string;
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly tenantStatus: TenantStatus;
  readonly membershipId: string;
  readonly membershipStatus: MembershipStatus;
  readonly joinedAt: Date;
  readonly actorType: AuthActorType;
  readonly roles: readonly string[];
  readonly permissions: readonly string[];
  readonly correlationId: string;
  readonly authSessionId?: string;
  readonly resolvedAt: Date;
}

export interface CreateAuthorizedTenantContextInput {
  readonly userId: string;
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly tenantStatus: TenantStatus;
  readonly membershipId: string;
  readonly membershipStatus: MembershipStatus;
  readonly joinedAt: Date;
  readonly actorType: AuthActorType;
  readonly roles?: readonly string[];
  readonly permissions?: readonly string[];
  readonly correlationId: string;
  readonly authSessionId?: string;
  readonly resolvedAt?: Date;
}

/**
 * Private registry ensuring forged plain objects or `{ ...ctx, tenantId: other }` clones
 * are rejected at runtime by TenantContextService and TenantTransactionService.
 */
const AUTHORIZED_CONTEXT_REGISTRY = new WeakSet<AuthorizedTenantContext>();

export function sealAuthorizedTenantContext(
  input: CreateAuthorizedTenantContextInput,
): AuthorizedTenantContext {
  if (
    !isValidUuid(input.userId) ||
    !isValidUuid(input.tenantId) ||
    !isValidUuid(input.membershipId) ||
    input.tenantStatus !== 'ACTIVE' ||
    input.membershipStatus !== 'ACTIVE' ||
    !input.correlationId.trim()
  ) {
    throw new Error('Cannot seal AuthorizedTenantContext with invalid or inactive state.');
  }

  const context: AuthorizedTenantContext = Object.freeze({
    userId: input.userId.toLowerCase(),
    tenantId: input.tenantId.toLowerCase(),
    tenantSlug: input.tenantSlug,
    tenantStatus: input.tenantStatus,
    membershipId: input.membershipId.toLowerCase(),
    membershipStatus: input.membershipStatus,
    joinedAt: new Date(input.joinedAt.getTime()),
    actorType: input.actorType,
    roles: Object.freeze([...(input.roles ?? [])]),
    permissions: Object.freeze([...(input.permissions ?? [])]),
    correlationId: input.correlationId.trim(),
    ...(input.authSessionId ? { authSessionId: input.authSessionId } : {}),
    resolvedAt: input.resolvedAt ? new Date(input.resolvedAt.getTime()) : new Date(),
  });

  AUTHORIZED_CONTEXT_REGISTRY.add(context);
  return context;
}

export function isAuthorizedTenantContext(value: unknown): value is AuthorizedTenantContext {
  if (typeof value !== 'object' || value === null || !Object.isFrozen(value)) {
    return false;
  }

  const candidate = value as AuthorizedTenantContext;
  return (
    AUTHORIZED_CONTEXT_REGISTRY.has(candidate) &&
    isValidUuid(candidate.userId) &&
    isValidUuid(candidate.tenantId) &&
    isValidUuid(candidate.membershipId) &&
    candidate.tenantStatus === 'ACTIVE' &&
    candidate.membershipStatus === 'ACTIVE'
  );
}

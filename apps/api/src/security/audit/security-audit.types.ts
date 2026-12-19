/**
 * Security-relevant audit event categories for multi-tenant isolation and access control.
 */
export type SecurityEventCategory =
  | 'AUTH_MISSING'
  | 'TENANT_CONTEXT_MISSING'
  | 'INVALID_TENANT_SELECTION'
  | 'INACTIVE_MEMBERSHIP_ACCESS'
  | 'REVOKED_MEMBERSHIP_ACCESS'
  | 'CROSS_TENANT_ACCESS_ATTEMPT'
  | 'TENANT_OWNERSHIP_VIOLATION'
  | 'RLS_POLICY_VIOLATION'
  | 'AUTHORIZATION_FAILURE'
  | 'TENANT_CONTEXT_RESOLVED';

export type SecurityAuditOutcome = 'ALLOWED' | 'DENIED' | 'ERROR';

export type SafeAuditMetadataValue = string | number | boolean | null;

export interface SecurityAuditEvent {
  readonly eventCategory: SecurityEventCategory;
  readonly outcome: SecurityAuditOutcome;
  readonly reasonCode: string;
  readonly correlationId: string;
  readonly timestamp: string;
  readonly userId: string | null;
  readonly tenantId: string | null;
  readonly requestedTenantId?: string | null;
  readonly membershipId?: string | null;
  readonly resource?: string;
  readonly metadata?: Readonly<Record<string, SafeAuditMetadataValue>>;
}

export interface RecordSecurityEventInput {
  readonly eventCategory: SecurityEventCategory;
  readonly outcome: SecurityAuditOutcome;
  readonly reasonCode: string;
  readonly correlationId?: string | null;
  readonly userId?: string | null;
  readonly tenantId?: string | null;
  readonly requestedTenantId?: string | null;
  readonly membershipId?: string | null;
  readonly resource?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

/**
 * Extension point for future Phase 11 AuditEvent persistence without creating premature business tables.
 */
export const SECURITY_AUDIT_SINK = Symbol('SECURITY_AUDIT_SINK');

export interface SecurityAuditSink {
  record(event: SecurityAuditEvent): Promise<void> | void;
}

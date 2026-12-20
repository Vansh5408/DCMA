/**
 * Security-relevant audit event categories for multi-tenant isolation and access control.
 */
export type SecurityEventCategory =
  | 'AUTH_MISSING'
  | 'AUTH_LOGIN_SUCCESS'
  | 'AUTH_LOGIN_FAILED'
  | 'AUTH_REGISTERED'
  | 'AUTH_TOKEN_REFRESHED'
  | 'AUTH_REFRESH_REUSE_DETECTED'
  | 'AUTH_LOGOUT'
  | 'AUTH_PASSWORD_CHANGED'
  | 'AUTH_PASSWORD_RESET_REQUESTED'
  | 'AUTH_PASSWORD_RESET_COMPLETED'
  | 'AUTH_EMAIL_VERIFICATION_REQUESTED'
  | 'AUTH_EMAIL_VERIFIED'
  | 'AUTH_TENANT_SWITCHED'
  | 'AUTH_SESSION_REVOKED'
  | 'CSRF_VALIDATION_FAILED'
  | 'RATE_LIMIT_EXCEEDED'
  | 'RBAC_PERMISSION_DENIED'
  | 'RBAC_ROLE_CHANGED'
  | 'RBAC_ROLE_CREATED'
  | 'RBAC_ROLE_UPDATED'
  | 'RBAC_ROLE_DELETED'
  | 'RBAC_PRIVILEGE_ESCALATION_ATTEMPT'
  | 'MEMBER_INVITED'
  | 'INVITATION_RESENT'
  | 'INVITATION_REVOKED'
  | 'INVITATION_ACCEPTED'
  | 'INVITATION_ACCEPT_FAILED'
  | 'MEMBER_SUSPENDED'
  | 'MEMBER_REACTIVATED'
  | 'MEMBER_REVOKED'
  | 'ORGANIZATION_CREATED'
  | 'ORGANIZATION_PROFILE_UPDATED'
  | 'ORGANIZATION_SETTINGS_UPDATED'
  | 'ORGANIZATION_STATUS_CHANGED'
  | 'ORGANIZATION_SUSPENDED'
  | 'ORGANIZATION_ARCHIVED'
  | 'ORGANIZATION_OWNERSHIP_TRANSFERRED'
  | 'SITE_CREATED'
  | 'SITE_UPDATED'
  | 'SITE_STATUS_CHANGED'
  | 'SITE_ARCHIVED'
  | 'BUILDING_CREATED'
  | 'BUILDING_UPDATED'
  | 'FLOOR_CREATED'
  | 'FLOOR_UPDATED'
  | 'ROOM_CREATED'
  | 'ROOM_UPDATED'
  | 'ROW_CREATED'
  | 'ROW_UPDATED'
  | 'FLOOR_PLAN_CREATED'
  | 'FLOOR_PLAN_UPDATED'
  | 'FLOOR_PLAN_DELETED'
  | 'FLOOR_PLAN_DRAFT_CREATED'
  | 'FLOOR_PLAN_ELEMENT_CREATED'
  | 'FLOOR_PLAN_ELEMENT_UPDATED'
  | 'FLOOR_PLAN_ELEMENT_DELETED'
  | 'FLOOR_PLAN_DRAFT_SAVED'
  | 'FLOOR_PLAN_PUBLISHED'
  | 'FLOOR_PLAN_VERSION_RESTORED'
  | 'FLOOR_PLAN_EXPORTED'
  | 'FACILITY_ACCESS_UPDATED'
  | 'FACILITY_ACCESS_DENIED'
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
  readonly targetRoleId?: string | null;
  readonly targetInvitationId?: string | null;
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
  readonly targetRoleId?: string | null;
  readonly targetInvitationId?: string | null;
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

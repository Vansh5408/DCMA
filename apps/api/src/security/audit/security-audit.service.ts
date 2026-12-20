import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  type RecordSecurityEventInput,
  SECURITY_AUDIT_SINK,
  type SafeAuditMetadataValue,
  type SecurityAuditEvent,
  type SecurityAuditSink,
} from './security-audit.types.js';

const SENSITIVE_KEY_PATTERN =
  /password|passphrase|secret|token|cookie|authorization|api[-_]?key|credential|private[-_]?key|raw[-_]?body/i;

const MAX_METADATA_STRING_LENGTH = 200;

function sanitizeAuditMetadata(
  raw?: Readonly<Record<string, unknown>>,
): Readonly<Record<string, SafeAuditMetadataValue>> | undefined {
  if (!raw) {
    return undefined;
  }

  const sanitized: Record<string, SafeAuditMetadataValue> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = '[REDACTED]';
      continue;
    }

    if (value === null || typeof value === 'boolean' || typeof value === 'number') {
      sanitized[key] = Number.isNaN(value) ? null : value;
    } else if (typeof value === 'string') {
      sanitized[key] =
        value.length > MAX_METADATA_STRING_LENGTH
          ? `${value.slice(0, MAX_METADATA_STRING_LENGTH)}...[truncated]`
          : value;
    }
  }

  return Object.keys(sanitized).length > 0 ? Object.freeze(sanitized) : undefined;
}

/**
 * Records structured, credential-safe security events and forwards them to an optional AuditEvent sink.
 */
@Injectable()
export class SecurityAuditService {
  private readonly logger = new Logger(SecurityAuditService.name);

  constructor(
    @Optional()
    @Inject(SECURITY_AUDIT_SINK)
    private readonly auditSink?: SecurityAuditSink | null,
  ) {}

  async record(input: RecordSecurityEventInput): Promise<SecurityAuditEvent> {
    const metadata = sanitizeAuditMetadata(input.metadata);
    const event: SecurityAuditEvent = {
      eventCategory: input.eventCategory,
      outcome: input.outcome,
      reasonCode: input.reasonCode,
      correlationId: input.correlationId?.trim() || 'unknown',
      timestamp: new Date().toISOString(),
      userId: input.userId ?? null,
      tenantId: input.tenantId ?? null,
      ...(input.requestedTenantId !== undefined
        ? { requestedTenantId: input.requestedTenantId }
        : {}),
      ...(input.membershipId !== undefined ? { membershipId: input.membershipId } : {}),
      ...(input.targetRoleId !== undefined ? { targetRoleId: input.targetRoleId } : {}),
      ...(input.targetInvitationId !== undefined
        ? { targetInvitationId: input.targetInvitationId }
        : {}),
      ...(input.resource ? { resource: input.resource } : {}),
      ...(metadata ? { metadata } : {}),
    };

    if (
      event.eventCategory === 'RLS_POLICY_VIOLATION' ||
      event.eventCategory === 'CROSS_TENANT_ACCESS_ATTEMPT' ||
      event.eventCategory === 'TENANT_OWNERSHIP_VIOLATION' ||
      event.outcome === 'ERROR'
    ) {
      this.logger.error(event, `Security event: ${event.eventCategory}`);
    } else if (event.outcome === 'DENIED') {
      this.logger.warn(event, `Security event: ${event.eventCategory}`);
    } else {
      this.logger.debug(event, `Security event: ${event.eventCategory}`);
    }

    if (this.auditSink) {
      try {
        await this.auditSink.record(event);
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Unknown sink failure';
        this.logger.error(
          {
            correlationId: event.correlationId,
            eventCategory: event.eventCategory,
            reason,
          },
          'Failed to dispatch security audit event to sink.',
        );
      }
    }

    return event;
  }
}

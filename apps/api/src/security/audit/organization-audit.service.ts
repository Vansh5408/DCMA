import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaTransactionClient } from '../../database/tenant-transaction.service.js';
import type {
  SafeAuditMetadataValue,
  SecurityAuditOutcome,
  SecurityEventCategory,
} from './security-audit.types.js';

const SENSITIVE_KEY_PATTERN =
  /password|passphrase|secret|token|cookie|authorization|api[-_]?key|credential|private[-_]?key|raw[-_]?body/i;

export function sanitizeAuditMetadataForDb(
  raw?: Readonly<Record<string, unknown>>,
): Record<string, SafeAuditMetadataValue> | undefined {
  if (!raw) {
    return undefined;
  }
  const out: Record<string, SafeAuditMetadataValue> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
      continue;
    }
    if (value === null || typeof value === 'boolean' || typeof value === 'number') {
      out[key] = Number.isNaN(value) ? null : value;
    } else if (typeof value === 'string') {
      out[key] = value.length > 200 ? `${value.slice(0, 200)}...[truncated]` : value;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

@Injectable()
export class OrganizationAuditService {
  async recordInTx(
    tx: PrismaTransactionClient,
    params: {
      tenantId: string;
      actorUserId: string | null;
      targetMembershipId?: string | null;
      targetRoleId?: string | null;
      targetInvitationId?: string | null;
      eventCategory: SecurityEventCategory;
      outcome: SecurityAuditOutcome;
      reasonCode: string;
      correlationId: string;
      resource?: string | null;
      metadata?: Readonly<Record<string, unknown>>;
    },
  ): Promise<void> {
    const delegate = (
      tx as unknown as {
        organizationAuditEvent?: {
          create: (args: {
            data: Prisma.OrganizationAuditEventUncheckedCreateInput;
          }) => Promise<unknown>;
        };
      }
    ).organizationAuditEvent;

    if (!delegate || typeof delegate.create !== 'function') {
      return;
    }

    const cleanMeta = sanitizeAuditMetadataForDb(params.metadata);
    await delegate.create({
      data: {
        tenantId: params.tenantId,
        actorUserId: params.actorUserId,
        targetMembershipId: params.targetMembershipId ?? null,
        targetRoleId: params.targetRoleId ?? null,
        targetInvitationId: params.targetInvitationId ?? null,
        eventCategory: params.eventCategory,
        outcome: params.outcome,
        reasonCode: params.reasonCode,
        correlationId: params.correlationId || 'unknown',
        resource: params.resource ?? null,
        ...(cleanMeta ? { metadataJson: cleanMeta as Prisma.InputJsonValue } : {}),
      },
    });
  }
}

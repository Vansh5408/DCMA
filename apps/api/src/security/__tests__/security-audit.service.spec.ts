import { SecurityAuditService } from '../audit/security-audit.service.js';
import type { SecurityAuditEvent, SecurityAuditSink } from '../audit/security-audit.types.js';

describe('SecurityAuditService', () => {
  it('redacts sensitive metadata fields and forwards events to registered AuditEvent sink', async () => {
    const recorded: SecurityAuditEvent[] = [];
    const sink: SecurityAuditSink = {
      record: (event) => {
        recorded.push(event);
      },
    };

    const service = new SecurityAuditService(sink);

    const event = await service.record({
      eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
      outcome: 'DENIED',
      reasonCode: 'UNAUTHORIZED_TENANT',
      correlationId: 'req-audit-1',
      userId: 'user-1',
      tenantId: 'tenant-1',
      requestedTenantId: 'tenant-2',
      metadata: {
        password: 'super-secret-password',
        accessToken: 'jwt-secret-token',
        authorization: 'Bearer abc',
        apiKey: 'dcam_live_123',
        attemptedAction: 'read_rack',
      },
    });

    expect(event.metadata).toEqual({
      password: '[REDACTED]',
      accessToken: '[REDACTED]',
      authorization: '[REDACTED]',
      apiKey: '[REDACTED]',
      attemptedAction: 'read_rack',
    });
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toEqual(event);
  });

  it('does not crash when an optional sink throws', async () => {
    const failingSink: SecurityAuditSink = {
      record: async () => {
        throw new Error('sink unavailable');
      },
    };

    const service = new SecurityAuditService(failingSink);
    await expect(
      service.record({
        eventCategory: 'AUTH_MISSING',
        outcome: 'DENIED',
        reasonCode: 'NO_SESSION',
        correlationId: 'req-audit-2',
      }),
    ).resolves.toMatchObject({
      eventCategory: 'AUTH_MISSING',
      outcome: 'DENIED',
    });
  });
});

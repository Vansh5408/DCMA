import { describe, expect, it } from 'vitest';
import { ApiErrorResponseSchema, ERROR_CODES, HealthApiResponseSchema } from '../index';

describe('DCAM Shared Contracts', () => {
  it('validates a compliant health API response envelope', () => {
    const payload = {
      data: {
        status: 'ok',
        service: 'dcam-api',
        version: '0.1.0',
        environment: 'development',
        timestamp: '2026-12-20T00:00:00.000Z',
        uptimeSeconds: 12.5,
        dependencies: {
          database: 'unconfigured',
          redis: 'unconfigured',
          storage: 'unconfigured',
        },
      },
      meta: {
        requestId: 'req-123',
        timestamp: '2026-12-20T00:00:00.000Z',
      },
    };

    const parsed = HealthApiResponseSchema.safeParse(payload);
    expect(parsed.success).toBe(true);
  });

  it('rejects missing error metadata on standard error envelopes', () => {
    const invalid = {
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Invalid payload',
        status: 400,
      },
    };

    const parsed = ApiErrorResponseSchema.safeParse(invalid);
    expect(parsed.success).toBe(false);
  });
});

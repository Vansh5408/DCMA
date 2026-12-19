import { ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { SecurityAuditService } from '../audit/security-audit.service.js';
import { hashOpaqueToken } from '../crypto/token-crypto.utils.js';
import type { AuthCookieService } from '../http/auth-cookie.service.js';
import { AUTH_COOKIE_NAMES, CSRF_HEADER_NAME } from '../http/auth-cookies.constants.js';
import { CsrfProtectionService } from '../http/csrf-protection.service.js';

describe('CsrfProtectionService', () => {
  const csrfToken = 'csrf_secret_random_token_value_123456';
  const expectedHash = hashOpaqueToken(csrfToken);

  function createService() {
    const configService = {
      get: jest.fn((key: string) =>
        key === 'corsOrigins' ? ['http://localhost:3000'] : undefined,
      ),
    } as unknown as ConfigService;

    const authCookieService = {
      extractCsrfTokenCookie: jest.fn((req: Request) => {
        const cookies = req.cookies as Record<string, string> | undefined;
        return cookies?.[AUTH_COOKIE_NAMES.CSRF_TOKEN] ?? null;
      }),
    } as unknown as AuthCookieService;

    const audit = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as SecurityAuditService;

    return {
      service: new CsrfProtectionService(configService, authCookieService, audit),
      audit,
    };
  }

  function makeReq(overrides: {
    method?: string;
    headers?: Record<string, string>;
    cookies?: Record<string, string>;
  }): Request {
    const headers = new Map<string, string>(
      Object.entries(overrides.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
    );
    return {
      method: overrides.method ?? 'POST',
      path: '/api/v1/auth/logout',
      cookies: overrides.cookies ?? {},
      header: (name: string) => headers.get(name.toLowerCase()),
    } as unknown as Request;
  }

  it('rejects state-changing requests from untrusted origins', async () => {
    const { service, audit } = createService();
    const req = makeReq({
      method: 'POST',
      headers: { origin: 'https://evil.attacker.example' },
    });

    await expect(
      service.validateStateChangingRequest(req, { isCookieAuthenticated: false }),
    ).rejects.toThrow(ForbiddenException);

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventCategory: 'CSRF_VALIDATION_FAILED',
        reasonCode: 'CSRF_ORIGIN_MISMATCH',
      }),
    );
  });

  it('rejects cookie-authenticated mutations when CSRF header/cookie/hash mismatch', async () => {
    const { service } = createService();

    const missingHeader = makeReq({
      cookies: { [AUTH_COOKIE_NAMES.CSRF_TOKEN]: csrfToken },
    });
    await expect(
      service.validateStateChangingRequest(missingHeader, {
        isCookieAuthenticated: true,
        expectedCsrfHash: expectedHash,
      }),
    ).rejects.toThrow(ForbiddenException);

    const wrongSessionBinding = makeReq({
      headers: {
        origin: 'http://localhost:3000',
        [CSRF_HEADER_NAME]: csrfToken,
      },
      cookies: { [AUTH_COOKIE_NAMES.CSRF_TOKEN]: csrfToken },
    });
    await expect(
      service.validateStateChangingRequest(wrongSessionBinding, {
        isCookieAuthenticated: true,
        expectedCsrfHash: hashOpaqueToken('different-token'),
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('permits matching double-submit CSRF token and origin, and permits safe GET requests', async () => {
    const { service } = createService();

    const validPost = makeReq({
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        [CSRF_HEADER_NAME]: csrfToken,
      },
      cookies: { [AUTH_COOKIE_NAMES.CSRF_TOKEN]: csrfToken },
    });

    await expect(
      service.validateStateChangingRequest(validPost, {
        isCookieAuthenticated: true,
        expectedCsrfHash: expectedHash,
      }),
    ).resolves.toBeUndefined();

    const safeGet = makeReq({
      method: 'GET',
      headers: { origin: 'https://external.example' },
    });
    await expect(
      service.validateStateChangingRequest(safeGet, { isCookieAuthenticated: true }),
    ).resolves.toBeUndefined();
  });
});

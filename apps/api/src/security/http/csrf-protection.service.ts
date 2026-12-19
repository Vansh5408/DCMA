import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ERROR_CODES } from '@dcam/contracts';
import type { Request } from 'express';
import type { RequestWithId } from '../../common/middleware/request-id.middleware.js';
import { SecurityAuditService } from '../audit/security-audit.service.js';
import { constantTimeEqual, hashOpaqueToken } from '../crypto/token-crypto.utils.js';
import { AuthCookieService } from './auth-cookie.service.js';
import { CSRF_HEADER_NAME } from './auth-cookies.constants.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function extractRequestOrigin(req: Request): string | null {
  const rawOrigin = req.header('origin')?.trim();
  if (rawOrigin) {
    return rawOrigin;
  }

  const rawReferer = req.header('referer')?.trim();
  if (!rawReferer) {
    return null;
  }

  try {
    return new URL(rawReferer).origin;
  } catch {
    return 'invalid-referer';
  }
}

@Injectable()
export class CsrfProtectionService {
  constructor(
    private readonly configService: ConfigService,
    private readonly authCookieService: AuthCookieService,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  async validateOrigin(req: Request): Promise<void> {
    if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
      return;
    }

    const origin = extractRequestOrigin(req);
    if (!origin) {
      return;
    }

    const allowedOrigins = this.configService.get<string[]>('corsOrigins') ?? [
      'http://localhost:3000',
    ];
    if (allowedOrigins.includes(origin)) {
      return;
    }

    const correlationId = (req as RequestWithId).requestId ?? 'unknown';
    await this.securityAudit.record({
      eventCategory: 'CSRF_VALIDATION_FAILED',
      outcome: 'DENIED',
      reasonCode: 'CSRF_ORIGIN_MISMATCH',
      correlationId,
      resource: req.path,
    });

    throw new ForbiddenException({
      code: ERROR_CODES.FORBIDDEN,
      message: 'Cross-origin state-changing request is forbidden.',
    });
  }

  async validateStateChangingRequest(
    req: Request,
    options: {
      isCookieAuthenticated: boolean;
      expectedCsrfHash?: string | null;
      userId?: string | null;
    },
  ): Promise<void> {
    if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
      return;
    }

    await this.validateOrigin(req);

    if (!options.isCookieAuthenticated) {
      return;
    }

    const correlationId = (req as RequestWithId).requestId ?? 'unknown';
    const headerToken = req.header(CSRF_HEADER_NAME)?.trim();
    const cookieToken = this.authCookieService.extractCsrfTokenCookie(req);

    if (!headerToken || !cookieToken || !constantTimeEqual(headerToken, cookieToken)) {
      await this.securityAudit.record({
        eventCategory: 'CSRF_VALIDATION_FAILED',
        outcome: 'DENIED',
        reasonCode: 'CSRF_DOUBLE_SUBMIT_MISMATCH',
        correlationId,
        userId: options.userId ?? null,
        resource: req.path,
      });
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message: 'Invalid or missing CSRF token.',
      });
    }

    if (
      options.expectedCsrfHash &&
      !constantTimeEqual(hashOpaqueToken(headerToken), options.expectedCsrfHash)
    ) {
      await this.securityAudit.record({
        eventCategory: 'CSRF_VALIDATION_FAILED',
        outcome: 'DENIED',
        reasonCode: 'CSRF_SESSION_BINDING_MISMATCH',
        correlationId,
        userId: options.userId ?? null,
        resource: req.path,
      });
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message: 'Invalid or missing CSRF token.',
      });
    }
  }
}

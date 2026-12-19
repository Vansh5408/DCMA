import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import type { RequestWithId } from '../../common/middleware/request-id.middleware.js';
import type { AuthConfig } from '../../config/configuration.js';
import { SecurityAuditService } from '../audit/security-audit.service.js';
import type { AuthPrincipalResolver, AuthenticatedPrincipal } from '../auth-principal.contract.js';
import { AuthCookieService } from '../http/auth-cookie.service.js';
import { CsrfProtectionService } from '../http/csrf-protection.service.js';
import type { AccessTokenJwtPayload } from './access-token.types.js';
import { SessionJwtValidationService } from './session-jwt-validation.service.js';

function extractBearerToken(req: Request): string | null {
  const authHeader = req.header('authorization')?.trim();
  if (!authHeader) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  return match?.[1]?.trim() || null;
}

/**
 * Production AuthPrincipalResolver bridging Passport JWT / HTTP-only cookie sessions,
 * database session state, and double-submit CSRF checks with Prompt 04's tenant isolation layer.
 */
@Injectable()
export class SessionJwtPrincipalResolver implements AuthPrincipalResolver {
  constructor(
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    private readonly authCookieService: AuthCookieService,
    private readonly csrfProtection: CsrfProtectionService,
    private readonly sessionValidation: SessionJwtValidationService,
    private readonly securityAudit: SecurityAuditService,
  ) {}

  async resolvePrincipal(req: Request): Promise<AuthenticatedPrincipal | null> {
    const cookieToken = this.authCookieService.extractAccessTokenCookie(req);
    const bearerToken = extractBearerToken(req);

    const rawToken = cookieToken ?? bearerToken;
    const isCookieAuthenticated = Boolean(cookieToken);

    if (!rawToken) {
      return null;
    }

    const authConfig = this.configService.get<AuthConfig>('auth');
    if (!authConfig) {
      return null;
    }

    let payload: AccessTokenJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessTokenJwtPayload>(rawToken, {
        secret: authConfig.jwtSecret,
        issuer: authConfig.jwtIssuer,
        audience: authConfig.jwtAudience,
      });
    } catch {
      const correlationId = (req as RequestWithId).requestId ?? 'unknown';
      await this.securityAudit.record({
        eventCategory: 'AUTHORIZATION_FAILURE',
        outcome: 'DENIED',
        reasonCode: 'INVALID_OR_EXPIRED_ACCESS_TOKEN',
        correlationId,
        resource: req.path,
      });
      return null;
    }

    const validated = await this.sessionValidation.validatePayload(
      payload,
      isCookieAuthenticated ? 'cookie' : 'bearer',
    );

    if (!validated) {
      return null;
    }

    await this.csrfProtection.validateStateChangingRequest(req, {
      isCookieAuthenticated,
      expectedCsrfHash: validated.csrfTokenHash,
      userId: validated.principal.userId,
    });

    return validated.principal;
  }
}

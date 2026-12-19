import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ERROR_CODES } from '@dcam/contracts';
import type { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { AuthConfig } from '../../config/configuration.js';
import type { AuthenticatedPrincipal } from '../auth-principal.contract.js';
import { AUTH_COOKIE_NAMES } from '../http/auth-cookies.constants.js';
import type { AccessTokenJwtPayload } from './access-token.types.js';
import { SessionJwtValidationService } from './session-jwt-validation.service.js';

function extractJwtFromCookieOrBearer(req: Request): string | null {
  const cookies = req?.cookies as Record<string, unknown> | undefined;
  const cookieToken = cookies?.[AUTH_COOKIE_NAMES.ACCESS_TOKEN];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }

  return ExtractJwt.fromAuthHeaderAsBearerToken()(req);
}

@Injectable()
export class JwtAuthStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    configService: ConfigService,
    private readonly sessionValidation: SessionJwtValidationService,
  ) {
    const authConfig = configService.get<AuthConfig>('auth');
    if (!authConfig) {
      throw new Error('AuthConfig must be initialized before JwtAuthStrategy.');
    }

    super({
      jwtFromRequest: extractJwtFromCookieOrBearer,
      ignoreExpiration: false,
      secretOrKey: authConfig.jwtSecret,
      issuer: authConfig.jwtIssuer,
      audience: authConfig.jwtAudience,
      passReqToCallback: true,
    });
  }

  async validate(req: Request, payload: AccessTokenJwtPayload): Promise<AuthenticatedPrincipal> {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const hasCookie = typeof cookies?.[AUTH_COOKIE_NAMES.ACCESS_TOKEN] === 'string';
    const result = await this.sessionValidation.validatePayload(
      payload,
      hasCookie ? 'cookie' : 'bearer',
    );
    if (!result) {
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Authentication is required.',
      });
    }
    return result.principal;
  }
}

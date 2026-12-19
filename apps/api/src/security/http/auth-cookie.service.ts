import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import type { AuthConfig } from '../../config/configuration.js';
import { AUTH_COOKIES_REFRESH_PATH, AUTH_COOKIE_NAMES } from './auth-cookies.constants.js';

@Injectable()
export class AuthCookieService {
  constructor(private readonly configService: ConfigService) {}

  private getAuthConfig(): AuthConfig {
    const auth = this.configService.get<AuthConfig>('auth');
    if (!auth) {
      throw new Error('AuthConfig is not initialized.');
    }
    return auth;
  }

  private buildBaseCookieOptions(
    httpOnly: boolean,
    path: string,
    maxAgeMs?: number,
  ): CookieOptions {
    const auth = this.getAuthConfig();
    return {
      httpOnly,
      secure: auth.cookieSecure,
      sameSite: auth.cookieSameSite,
      path,
      ...(auth.cookieDomain ? { domain: auth.cookieDomain } : {}),
      ...(maxAgeMs !== undefined ? { maxAge: maxAgeMs } : {}),
    };
  }

  setAccessTokenCookie(res: Response, accessToken: string): void {
    const auth = this.getAuthConfig();
    res.cookie(
      AUTH_COOKIE_NAMES.ACCESS_TOKEN,
      accessToken,
      this.buildBaseCookieOptions(true, '/', auth.accessTtlSeconds * 1000),
    );
  }

  setSessionCookies(
    res: Response,
    tokens: {
      accessToken: string;
      refreshToken: string;
      csrfToken: string;
    },
  ): void {
    const auth = this.getAuthConfig();

    this.setAccessTokenCookie(res, tokens.accessToken);
    res.cookie(
      AUTH_COOKIE_NAMES.REFRESH_TOKEN,
      tokens.refreshToken,
      this.buildBaseCookieOptions(
        true,
        AUTH_COOKIES_REFRESH_PATH,
        auth.refreshTokenTtlSeconds * 1000,
      ),
    );
    // Readable by authorized browser client JS strictly for X-CSRF-Token double-submit echo.
    res.cookie(
      AUTH_COOKIE_NAMES.CSRF_TOKEN,
      tokens.csrfToken,
      this.buildBaseCookieOptions(false, '/', auth.refreshTokenTtlSeconds * 1000),
    );
  }

  clearSessionCookies(res: Response): void {
    res.clearCookie(AUTH_COOKIE_NAMES.ACCESS_TOKEN, this.buildBaseCookieOptions(true, '/'));
    res.clearCookie(
      AUTH_COOKIE_NAMES.REFRESH_TOKEN,
      this.buildBaseCookieOptions(true, AUTH_COOKIES_REFRESH_PATH),
    );
    res.clearCookie(AUTH_COOKIE_NAMES.CSRF_TOKEN, this.buildBaseCookieOptions(false, '/'));
  }

  extractAccessTokenCookie(req: Request): string | null {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const raw = cookies?.[AUTH_COOKIE_NAMES.ACCESS_TOKEN];
    return typeof raw === 'string' && raw.length > 0 ? raw : null;
  }

  extractRefreshTokenCookie(req: Request): string | null {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const raw = cookies?.[AUTH_COOKIE_NAMES.REFRESH_TOKEN];
    return typeof raw === 'string' && raw.length > 0 ? raw : null;
  }

  extractCsrfTokenCookie(req: Request): string | null {
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const raw = cookies?.[AUTH_COOKIE_NAMES.CSRF_TOKEN];
    return typeof raw === 'string' && raw.length > 0 ? raw : null;
  }
}

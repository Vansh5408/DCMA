import { Injectable } from '@nestjs/common';
import type { Request } from 'express';

export type AuthActorType = 'USER' | 'SERVICE_ACCOUNT' | 'API_KEY';

export type AuthenticatedUserStatus =
  'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';

/**
 * Verified identity contract produced by the future Authentication module.
 * Tenant isolation components MUST consume this contract rather than trusting raw HTTP headers.
 */
export interface AuthenticatedPrincipal {
  readonly userId: string;
  readonly userStatus?: AuthenticatedUserStatus;
  readonly actorType: AuthActorType;
  /** Server-bound tenant identifier from verified session/API key when pinned. */
  readonly sessionTenantId?: string | null;
  /** Safe session/token identifier for audit correlation (never a secret/raw token). */
  readonly authSessionId?: string;
  readonly roles?: readonly string[];
  readonly permissions?: readonly string[];
  readonly authMethod?: string;
  readonly isPlatformAdmin?: boolean;
}

export const AUTH_PRINCIPAL_RESOLVER = Symbol('AUTH_PRINCIPAL_RESOLVER');

export interface AuthPrincipalResolver {
  /**
   * Resolves a verified AuthenticatedPrincipal from an authenticated request credential
   * (e.g. HTTP-only session cookie, OIDC token, or hashed API key).
   * Must return null when no valid authentication is present.
   */
  resolvePrincipal(request: Request): Promise<AuthenticatedPrincipal | null>;
}

/**
 * Default fail-closed resolver registered until the Authentication module is implemented.
 * Intentionally ignores unverified headers, query parameters, and request bodies.
 */
@Injectable()
export class UnconfiguredAuthPrincipalResolver implements AuthPrincipalResolver {
  async resolvePrincipal(_request: Request): Promise<AuthenticatedPrincipal | null> {
    return null;
  }
}

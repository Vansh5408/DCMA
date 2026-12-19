import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  type AuthMembershipSummary,
  type AuthMessagePayload,
  type AuthSessionSummary,
  type AuthStatePayload,
  type AuthUserProfile,
  type ChangePasswordRequest,
  type ConfirmEmailVerificationInput,
  ERROR_CODES,
  type ForgotPasswordRequest,
  type LoginRequest,
  type RegisterRequest,
  type RegisterResponsePayload,
  type ResetPasswordRequest,
} from '@dcam/contracts';
import type { Request, Response } from 'express';
import type { AuthConfig } from '../../config/configuration.js';
import { normalizeEmail } from '../../database/database.utils.js';
import { PrismaService } from '../../database/prisma.service.js';
import type {
  MembershipStatus,
  RoleScope,
  SessionStatus,
  TenantStatus,
  UserStatus,
} from '../../generated/prisma/enums.js';
import { SecurityAuditService } from '../../security/audit/security-audit.service.js';
import type { AuthenticatedPrincipal } from '../../security/auth-principal.contract.js';
import type { AccessTokenJwtPayload } from '../../security/auth-session/access-token.types.js';
import { isValidUuid } from '../../security/context/tenant-context.types.js';
import { PasswordHasherService } from '../../security/crypto/password-hasher.service.js';
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPrivacySafeIp,
  summarizeUserAgent,
} from '../../security/crypto/token-crypto.utils.js';
import { AuthCookieService } from '../../security/http/auth-cookie.service.js';
import { CsrfProtectionService } from '../../security/http/csrf-protection.service.js';
import { TenantMembershipService } from '../../security/membership/tenant-membership.service.js';
import { RbacEvaluationService } from '../../security/rbac/rbac-evaluation.service.js';
import { AuthEmailDeliveryService } from './email/auth-email.service.js';

interface RawUserMembershipRow {
  membership_id: string;
  tenant_id: string;
  tenant_name: string;
  tenant_slug: string;
  tenant_status: TenantStatus;
  membership_status: MembershipStatus;
  joined_at: Date | null;
  roles_json:
    | string
    | Array<{
        id: string;
        slug: string;
        name: string;
        scope: RoleScope;
      }>;
}

interface LockedRefreshTokenRow {
  id: string;
  session_id: string;
  token_family_id: string;
  token_hash: string;
  expires_at: Date;
  consumed_at: Date | null;
  revoked_at: Date | null;
}

interface LockedPasswordResetTokenRow {
  id: string;
  user_id: string;
  expires_at: Date;
  consumed_at: Date | null;
  revoked_at: Date | null;
}

interface LockedEmailVerificationTokenRow {
  id: string;
  user_id: string;
  email: string;
  expires_at: Date;
  consumed_at: Date | null;
  revoked_at: Date | null;
}

function toUserProfile(user: {
  id: string;
  email: string;
  displayName: string;
  status: UserStatus;
  emailVerifiedAt: Date | null;
  isPlatformAdmin: boolean;
  createdAt: Date;
}): AuthUserProfile {
  return {
    id: user.id,
    email: user.email,
    normalizedEmail: user.email,
    displayName: user.displayName,
    accountStatus: user.status,
    emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
    isPlatformAdmin: user.isPlatformAdmin,
    createdAt: user.createdAt.toISOString(),
  };
}

function toSessionSummary(
  session: {
    id: string;
    status: SessionStatus;
    activeTenantId: string | null;
    userAgentSummary: string | null;
    createdAt: Date;
    lastUsedAt: Date;
    expiresAt: Date;
  },
  currentSessionId?: string,
): AuthSessionSummary {
  return {
    id: session.id,
    status: session.status,
    activeTenantId: session.activeTenantId,
    userAgentSummary: session.userAgentSummary,
    createdAt: session.createdAt.toISOString(),
    lastUsedAt: session.lastUsedAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    isCurrent: currentSessionId !== undefined && session.id === currentSessionId,
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly configService: ConfigService,
    private readonly prismaService: PrismaService,
    private readonly jwtService: JwtService,
    private readonly passwordHasher: PasswordHasherService,
    private readonly authCookieService: AuthCookieService,
    private readonly csrfProtection: CsrfProtectionService,
    private readonly tenantMembershipService: TenantMembershipService,
    private readonly rbacEvaluation: RbacEvaluationService,
    private readonly securityAudit: SecurityAuditService,
    private readonly emailDelivery: AuthEmailDeliveryService,
  ) {}

  private getAuthConfig(): AuthConfig {
    const auth = this.configService.get<AuthConfig>('auth');
    if (!auth) {
      throw new Error('AuthConfig is not initialized.');
    }
    return auth;
  }

  async register(input: RegisterRequest, correlationId: string): Promise<RegisterResponsePayload> {
    this.prismaService.ensureConfigured();
    const email = normalizeEmail(input.email);
    const displayName = input.displayName.trim();

    this.passwordHasher.assertPasswordNotContextualOrCommon(input.password, {
      email,
      displayName,
    });

    const passwordHash = await this.passwordHasher.hashPassword(input.password);
    const authConfig = this.getAuthConfig();
    const rawVerificationToken = generateOpaqueToken(32);
    const verificationTokenHash = hashOpaqueToken(rawVerificationToken);
    const verificationExpiresAt = new Date(
      Date.now() + authConfig.emailVerificationTtlSeconds * 1000,
    );

    const existing = await this.prismaService.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: ERROR_CODES.CONFLICT,
        message: 'An account with this email address already exists.',
      });
    }

    const createdUser = await this.prismaService.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          displayName,
          status: 'PENDING_VERIFICATION',
          isPlatformAdmin: false,
        },
      });

      await tx.userCredential.create({
        data: {
          userId: user.id,
          passwordHash,
          passwordUpdatedAt: new Date(),
        },
      });

      await tx.emailVerificationToken.create({
        data: {
          userId: user.id,
          email: user.email,
          tokenHash: verificationTokenHash,
          expiresAt: verificationExpiresAt,
        },
      });

      return user;
    });

    const delivery = await this.emailDelivery.sendVerificationEmail({
      userId: createdUser.id,
      toEmail: createdUser.email,
      displayName: createdUser.displayName,
      verificationToken: rawVerificationToken,
      expiresAt: verificationExpiresAt,
      correlationId,
    });

    await this.securityAudit.record({
      eventCategory: 'AUTH_REGISTERED',
      outcome: 'ALLOWED',
      reasonCode: 'USER_REGISTERED',
      correlationId,
      userId: createdUser.id,
    });

    return {
      user: toUserProfile(createdUser),
      emailVerificationRequired: true,
      verificationDeliveryMode: delivery.mode,
      message: 'Registration completed. Please verify your email address before signing in.',
    };
  }

  async requestEmailVerification(
    params: { email?: string; principal?: AuthenticatedPrincipal | null },
    correlationId: string,
  ): Promise<AuthMessagePayload> {
    this.prismaService.ensureConfigured();

    const targetUserId: string | null = params.principal?.userId ?? null;
    const targetEmail: string | null = params.email ? normalizeEmail(params.email) : null;

    if (!targetUserId && !targetEmail) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Email address is required.',
      });
    }

    const user = targetUserId
      ? await this.prismaService.user.findUnique({ where: { id: targetUserId } })
      : await this.prismaService.user.findUnique({ where: { email: targetEmail! } });

    if (user && user.status === 'PENDING_VERIFICATION' && user.emailVerifiedAt === null) {
      const authConfig = this.getAuthConfig();
      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashOpaqueToken(rawToken);
      const expiresAt = new Date(Date.now() + authConfig.emailVerificationTtlSeconds * 1000);

      await this.prismaService.$transaction(async (tx) => {
        await tx.emailVerificationToken.updateMany({
          where: {
            userId: user.id,
            consumedAt: null,
            revokedAt: null,
          },
          data: { revokedAt: new Date() },
        });

        await tx.emailVerificationToken.create({
          data: {
            userId: user.id,
            email: user.email,
            tokenHash,
            expiresAt,
          },
        });
      });

      await this.emailDelivery.sendVerificationEmail({
        userId: user.id,
        toEmail: user.email,
        displayName: user.displayName,
        verificationToken: rawToken,
        expiresAt,
        correlationId,
      });

      await this.securityAudit.record({
        eventCategory: 'AUTH_EMAIL_VERIFICATION_REQUESTED',
        outcome: 'ALLOWED',
        reasonCode: 'VERIFICATION_TOKEN_ISSUED',
        correlationId,
        userId: user.id,
      });
    }

    return {
      message:
        'If an unverified account matches that email address, verification instructions have been queued.',
    };
  }

  async confirmEmailVerification(
    input: ConfirmEmailVerificationInput,
    correlationId: string,
  ): Promise<AuthMessagePayload> {
    this.prismaService.ensureConfigured();
    const tokenHash = hashOpaqueToken(input.token.trim());
    const now = new Date();

    const verifiedUserId = await this.prismaService.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<LockedEmailVerificationTokenRow[]>`
        SELECT id, user_id, email, expires_at, consumed_at, revoked_at
        FROM "email_verification_tokens"
        WHERE "token_hash" = ${tokenHash}
        FOR UPDATE
      `;
      const tokenRow = rows[0];
      if (
        !tokenRow ||
        tokenRow.consumed_at !== null ||
        tokenRow.revoked_at !== null ||
        tokenRow.expires_at <= now
      ) {
        return null;
      }

      const user = await tx.user.findUnique({ where: { id: tokenRow.user_id } });
      if (!user || user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
        return null;
      }

      await tx.emailVerificationToken.update({
        where: { id: tokenRow.id },
        data: { consumedAt: now },
      });

      await tx.user.update({
        where: { id: user.id },
        data: {
          emailVerifiedAt: user.emailVerifiedAt ?? now,
          ...(user.status === 'PENDING_VERIFICATION' ? { status: 'ACTIVE' } : {}),
        },
      });

      return user.id;
    });

    if (!verifiedUserId) {
      await this.securityAudit.record({
        eventCategory: 'AUTHORIZATION_FAILURE',
        outcome: 'DENIED',
        reasonCode: 'INVALID_OR_EXPIRED_VERIFICATION_TOKEN',
        correlationId,
      });
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Verification token is invalid or has expired.',
      });
    }

    await this.securityAudit.record({
      eventCategory: 'AUTH_EMAIL_VERIFIED',
      outcome: 'ALLOWED',
      reasonCode: 'EMAIL_VERIFIED',
      correlationId,
      userId: verifiedUserId,
    });

    return { message: 'Email address verified successfully.' };
  }

  async login(
    input: LoginRequest,
    req: Request,
    res: Response,
    correlationId: string,
  ): Promise<AuthStatePayload> {
    this.prismaService.ensureConfigured();
    await this.csrfProtection.validateOrigin(req);

    const email = normalizeEmail(input.email);
    const user = await this.prismaService.user.findUnique({
      where: { email },
      include: { credential: true },
    });

    if (!user || !user.credential) {
      await this.passwordHasher.verifyDummyPassword(input.password);
      await this.securityAudit.record({
        eventCategory: 'AUTH_LOGIN_FAILED',
        outcome: 'DENIED',
        reasonCode: 'INVALID_CREDENTIALS',
        correlationId,
      });
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Invalid email or password.',
      });
    }

    const passwordValid = await this.passwordHasher.verifyPassword(
      input.password,
      user.credential.passwordHash,
    );
    if (!passwordValid) {
      await this.securityAudit.record({
        eventCategory: 'AUTH_LOGIN_FAILED',
        outcome: 'DENIED',
        reasonCode: 'INVALID_PASSWORD',
        correlationId,
        userId: user.id,
      });
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Invalid email or password.',
      });
    }

    if (user.status === 'PENDING_VERIFICATION') {
      await this.securityAudit.record({
        eventCategory: 'AUTH_LOGIN_FAILED',
        outcome: 'DENIED',
        reasonCode: 'EMAIL_NOT_VERIFIED',
        correlationId,
        userId: user.id,
      });
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message: 'Email verification is required before signing in.',
      });
    }

    if (user.status !== 'ACTIVE') {
      await this.securityAudit.record({
        eventCategory: 'AUTH_LOGIN_FAILED',
        outcome: 'DENIED',
        reasonCode: `ACCOUNT_${user.status}`,
        correlationId,
        userId: user.id,
      });
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message: 'Account is suspended or deactivated.',
      });
    }

    const memberships = await this.listUserMemberships(user.id);
    const activeMemberships = memberships.filter(
      (m) => m.membershipStatus === 'ACTIVE' && m.tenantStatus === 'ACTIVE',
    );

    let activeTenantId: string | null = null;
    if (input.tenantId) {
      const targetTenantId = input.tenantId.toLowerCase();
      const matched = activeMemberships.find((m) => m.tenantId === targetTenantId);
      if (!matched) {
        await this.securityAudit.record({
          eventCategory: 'CROSS_TENANT_ACCESS_ATTEMPT',
          outcome: 'DENIED',
          reasonCode: 'UNAUTHORIZED_LOGIN_TENANT',
          correlationId,
          userId: user.id,
          requestedTenantId: targetTenantId,
        });
        throw new ForbiddenException({
          code: ERROR_CODES.FORBIDDEN,
          message: 'Access to the requested tenant is denied.',
        });
      }
      activeTenantId = matched.tenantId;
    } else if (activeMemberships.length === 1 && activeMemberships[0]) {
      activeTenantId = activeMemberships[0].tenantId;
    }

    const authConfig = this.getAuthConfig();
    const now = new Date();
    const sessionExpiresAt = new Date(now.getTime() + authConfig.sessionTtlSeconds * 1000);
    const refreshExpiresAt = new Date(now.getTime() + authConfig.refreshTokenTtlSeconds * 1000);

    const rawRefreshToken = generateOpaqueToken(32);
    const refreshTokenHash = hashOpaqueToken(rawRefreshToken);
    const rawCsrfToken = generateOpaqueToken(32);
    const csrfTokenHash = hashOpaqueToken(rawCsrfToken);
    const tokenFamilyId = randomUUID();

    const userAgentSummary = summarizeUserAgent(req.header('user-agent'));
    const ipAddressHash = hashPrivacySafeIp(req.ip, authConfig.ipHashSecret);

    const session = await this.prismaService.$transaction(async (tx) => {
      const createdSession = await tx.authSession.create({
        data: {
          userId: user.id,
          status: 'ACTIVE',
          activeTenantId,
          refreshTokenFamilyId: tokenFamilyId,
          csrfTokenHash,
          userAgentSummary,
          ipAddressHash,
          lastUsedAt: now,
          expiresAt: sessionExpiresAt,
        },
      });

      await tx.refreshToken.create({
        data: {
          sessionId: createdSession.id,
          tokenFamilyId,
          tokenHash: refreshTokenHash,
          expiresAt: refreshExpiresAt,
        },
      });

      await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: now },
      });

      return createdSession;
    });

    const accessToken = await this.mintAccessToken({
      userId: user.id,
      sessionId: session.id,
      activeTenantId,
    });

    this.authCookieService.setSessionCookies(res, {
      accessToken,
      refreshToken: rawRefreshToken,
      csrfToken: rawCsrfToken,
    });

    const activePermissions = await this.resolveActivePermissions(
      {
        userId: user.id,
        userStatus: user.status,
        actorType: 'USER',
        sessionTenantId: activeTenantId,
        authSessionId: session.id,
        isPlatformAdmin: user.isPlatformAdmin,
      },
      activeTenantId,
      correlationId,
    );

    await this.securityAudit.record({
      eventCategory: 'AUTH_LOGIN_SUCCESS',
      outcome: 'ALLOWED',
      reasonCode: 'SESSION_CREATED',
      correlationId,
      userId: user.id,
      tenantId: activeTenantId,
      metadata: {
        sessionId: session.id,
      },
    });

    return {
      user: toUserProfile(user),
      activeTenantId,
      activePermissions,
      memberships,
      session: toSessionSummary(session, session.id),
    };
  }

  async refresh(req: Request, res: Response, correlationId: string): Promise<AuthStatePayload> {
    this.prismaService.ensureConfigured();
    await this.csrfProtection.validateOrigin(req);

    const rawRefreshToken = this.authCookieService.extractRefreshTokenCookie(req);
    if (!rawRefreshToken) {
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Refresh token is missing.',
      });
    }

    const presentedHash = hashOpaqueToken(rawRefreshToken);
    const authConfig = this.getAuthConfig();
    const now = new Date();
    const rawNextRefreshToken = generateOpaqueToken(32);
    const nextRefreshHash = hashOpaqueToken(rawNextRefreshToken);
    const rawNextCsrfToken = generateOpaqueToken(32);
    const nextCsrfHash = hashOpaqueToken(rawNextCsrfToken);

    const outcome = await this.prismaService.$transaction(async (tx) => {
      const tokenRows = await tx.$queryRaw<LockedRefreshTokenRow[]>`
        SELECT id, session_id, token_family_id, token_hash, expires_at, consumed_at, revoked_at
        FROM "refresh_tokens"
        WHERE "token_hash" = ${presentedHash}
        FOR UPDATE
      `;
      const tokenRow = tokenRows[0];

      if (!tokenRow) {
        return { kind: 'invalid' as const };
      }

      const session = await tx.authSession.findUnique({
        where: { id: tokenRow.session_id },
        include: { user: true },
      });

      if (!session) {
        return { kind: 'invalid' as const };
      }

      // Verify session-bound CSRF token before rotating.
      await this.csrfProtection.validateStateChangingRequest(req, {
        isCookieAuthenticated: true,
        expectedCsrfHash: session.csrfTokenHash,
        userId: session.userId,
      });

      // Reuse detection: any previously consumed or revoked refresh token revokes the entire family.
      if (tokenRow.consumed_at !== null || tokenRow.revoked_at !== null) {
        await tx.refreshToken.updateMany({
          where: { tokenFamilyId: tokenRow.token_family_id, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.authSession.update({
          where: { id: session.id },
          data: {
            status: 'REVOKED',
            revokedAt: now,
            revokedReason: 'REFRESH_TOKEN_REUSE_DETECTED',
          },
        });
        return {
          kind: 'reuse_detected' as const,
          userId: session.userId,
          sessionId: session.id,
          familyId: tokenRow.token_family_id,
        };
      }

      if (
        session.status !== 'ACTIVE' ||
        session.revokedAt !== null ||
        session.expiresAt <= now ||
        tokenRow.expires_at <= now ||
        session.user.status !== 'ACTIVE'
      ) {
        if (session.expiresAt <= now && session.status === 'ACTIVE') {
          await tx.authSession.update({
            where: { id: session.id },
            data: { status: 'EXPIRED' },
          });
        }
        return { kind: 'expired' as const, userId: session.userId };
      }

      const nextTokenId = randomUUID();
      const nextRefreshExpiresAt = new Date(
        Math.min(
          now.getTime() + authConfig.refreshTokenTtlSeconds * 1000,
          session.expiresAt.getTime(),
        ),
      );

      await tx.refreshToken.create({
        data: {
          id: nextTokenId,
          sessionId: session.id,
          tokenFamilyId: tokenRow.token_family_id,
          tokenHash: nextRefreshHash,
          expiresAt: nextRefreshExpiresAt,
        },
      });

      await tx.refreshToken.update({
        where: { id: tokenRow.id },
        data: {
          consumedAt: now,
          replacedByTokenId: nextTokenId,
        },
      });

      const updatedSession = await tx.authSession.update({
        where: { id: session.id },
        data: {
          lastUsedAt: now,
          csrfTokenHash: nextCsrfHash,
        },
      });

      return {
        kind: 'rotated' as const,
        user: session.user,
        session: updatedSession,
      };
    });

    if (outcome.kind === 'reuse_detected') {
      this.authCookieService.clearSessionCookies(res);
      await this.securityAudit.record({
        eventCategory: 'AUTH_REFRESH_REUSE_DETECTED',
        outcome: 'DENIED',
        reasonCode: 'REFRESH_TOKEN_REUSE_DETECTED',
        correlationId,
        userId: outcome.userId,
        metadata: {
          sessionId: outcome.sessionId,
          tokenFamilyId: outcome.familyId,
        },
      });
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Session terminated due to refresh token reuse detection.',
      });
    }

    if (outcome.kind !== 'rotated') {
      this.authCookieService.clearSessionCookies(res);
      await this.securityAudit.record({
        eventCategory: 'AUTH_LOGIN_FAILED',
        outcome: 'DENIED',
        reasonCode:
          outcome.kind === 'expired' ? 'REFRESH_SESSION_EXPIRED' : 'INVALID_REFRESH_TOKEN',
        correlationId,
        userId: outcome.kind === 'expired' ? outcome.userId : null,
      });
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Invalid or expired refresh token.',
      });
    }

    const memberships = await this.listUserMemberships(outcome.user.id);
    let activeTenantId = outcome.session.activeTenantId;
    if (
      activeTenantId &&
      !memberships.some(
        (m) =>
          m.tenantId === activeTenantId &&
          m.membershipStatus === 'ACTIVE' &&
          m.tenantStatus === 'ACTIVE',
      )
    ) {
      activeTenantId = null;
      await this.prismaService.authSession.update({
        where: { id: outcome.session.id },
        data: { activeTenantId: null },
      });
    }

    const accessToken = await this.mintAccessToken({
      userId: outcome.user.id,
      sessionId: outcome.session.id,
      activeTenantId,
    });

    this.authCookieService.setSessionCookies(res, {
      accessToken,
      refreshToken: rawNextRefreshToken,
      csrfToken: rawNextCsrfToken,
    });

    const activePermissions = await this.resolveActivePermissions(
      {
        userId: outcome.user.id,
        userStatus: outcome.user.status,
        actorType: 'USER',
        sessionTenantId: activeTenantId,
        authSessionId: outcome.session.id,
        isPlatformAdmin: outcome.user.isPlatformAdmin,
      },
      activeTenantId,
      correlationId,
    );

    await this.securityAudit.record({
      eventCategory: 'AUTH_TOKEN_REFRESHED',
      outcome: 'ALLOWED',
      reasonCode: 'REFRESH_TOKEN_ROTATED',
      correlationId,
      userId: outcome.user.id,
      tenantId: activeTenantId,
      metadata: { sessionId: outcome.session.id },
    });

    return {
      user: toUserProfile(outcome.user),
      activeTenantId,
      activePermissions,
      memberships,
      session: toSessionSummary({ ...outcome.session, activeTenantId }, outcome.session.id),
    };
  }

  async getMe(principal: AuthenticatedPrincipal, correlationId: string): Promise<AuthStatePayload> {
    this.prismaService.ensureConfigured();
    if (!principal.authSessionId) {
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Authenticated session is required.',
      });
    }

    const session = await this.prismaService.authSession.findUnique({
      where: { id: principal.authSessionId },
      include: { user: true },
    });
    if (!session || session.userId !== principal.userId || session.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Authenticated session is invalid.',
      });
    }

    const memberships = await this.listUserMemberships(session.userId);
    const activePermissions = await this.resolveActivePermissions(
      principal,
      session.activeTenantId,
      correlationId,
    );

    return {
      user: toUserProfile(session.user),
      activeTenantId: session.activeTenantId,
      activePermissions,
      memberships,
      session: toSessionSummary(session, session.id),
    };
  }

  async switchTenant(
    principal: AuthenticatedPrincipal,
    tenantId: string,
    res: Response,
    correlationId: string,
  ): Promise<AuthStatePayload> {
    this.prismaService.ensureConfigured();
    if (!principal.authSessionId) {
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Authenticated session is required.',
      });
    }

    const authorizedContext = await this.tenantMembershipService.validateAndCreateContext({
      principal,
      requestedTenantId: tenantId,
      correlationId,
    });

    const updatedSession = await this.prismaService.authSession.update({
      where: { id: principal.authSessionId },
      data: {
        activeTenantId: authorizedContext.tenantId,
        lastUsedAt: new Date(),
      },
      include: { user: true },
    });

    // If cookie-authenticated, re-issue the short-lived HttpOnly access cookie with the new active tenant claim.
    if (principal.authMethod === 'cookie') {
      const accessToken = await this.mintAccessToken({
        userId: principal.userId,
        sessionId: updatedSession.id,
        activeTenantId: authorizedContext.tenantId,
      });
      this.authCookieService.setAccessTokenCookie(res, accessToken);
    }

    const memberships = await this.listUserMemberships(principal.userId);
    const evaluated = await this.rbacEvaluation.evaluateForContext(authorizedContext);

    await this.securityAudit.record({
      eventCategory: 'AUTH_TENANT_SWITCHED',
      outcome: 'ALLOWED',
      reasonCode: 'ACTIVE_TENANT_UPDATED',
      correlationId,
      userId: principal.userId,
      tenantId: authorizedContext.tenantId,
      membershipId: authorizedContext.membershipId,
    });

    return {
      user: toUserProfile(updatedSession.user),
      activeTenantId: authorizedContext.tenantId,
      activePermissions: [...evaluated.permissions],
      memberships,
      session: toSessionSummary(updatedSession, updatedSession.id),
    };
  }

  async changePassword(
    principal: AuthenticatedPrincipal,
    input: ChangePasswordRequest,
    res: Response,
    correlationId: string,
  ): Promise<AuthMessagePayload> {
    this.prismaService.ensureConfigured();
    const user = await this.prismaService.user.findUnique({
      where: { id: principal.userId },
      include: { credential: true },
    });

    if (!user || !user.credential || user.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Authenticated user is invalid.',
      });
    }

    const currentMatches = await this.passwordHasher.verifyPassword(
      input.currentPassword,
      user.credential.passwordHash,
    );
    if (!currentMatches) {
      await this.securityAudit.record({
        eventCategory: 'AUTHORIZATION_FAILURE',
        outcome: 'DENIED',
        reasonCode: 'INVALID_CURRENT_PASSWORD',
        correlationId,
        userId: user.id,
      });
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Current password is incorrect.',
      });
    }

    if (input.currentPassword === input.newPassword) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'New password must differ from current password.',
      });
    }

    this.passwordHasher.assertPasswordNotContextualOrCommon(input.newPassword, {
      email: user.email,
      displayName: user.displayName,
    });

    const newHash = await this.passwordHasher.hashPassword(input.newPassword);
    const now = new Date();

    await this.prismaService.$transaction(async (tx) => {
      await tx.userCredential.update({
        where: { userId: user.id },
        data: {
          passwordHash: newHash,
          passwordUpdatedAt: now,
        },
      });

      await this.revokeAllUserSessionsInTx(tx, user.id, 'PASSWORD_CHANGED', now);
    });

    this.authCookieService.clearSessionCookies(res);

    await this.securityAudit.record({
      eventCategory: 'AUTH_PASSWORD_CHANGED',
      outcome: 'ALLOWED',
      reasonCode: 'PASSWORD_UPDATED_SESSIONS_REVOKED',
      correlationId,
      userId: user.id,
    });

    return {
      message: 'Password updated successfully. All active sessions have been revoked.',
    };
  }

  async forgotPassword(
    input: ForgotPasswordRequest,
    correlationId: string,
  ): Promise<AuthMessagePayload> {
    this.prismaService.ensureConfigured();
    const email = normalizeEmail(input.email);
    const user = await this.prismaService.user.findUnique({ where: { email } });

    if (user && user.status === 'ACTIVE') {
      const authConfig = this.getAuthConfig();
      const rawToken = generateOpaqueToken(32);
      const tokenHash = hashOpaqueToken(rawToken);
      const expiresAt = new Date(Date.now() + authConfig.passwordResetTtlSeconds * 1000);

      await this.prismaService.$transaction(async (tx) => {
        await tx.passwordResetToken.updateMany({
          where: { userId: user.id, consumedAt: null, revokedAt: null },
          data: { revokedAt: new Date() },
        });

        await tx.passwordResetToken.create({
          data: {
            userId: user.id,
            tokenHash,
            expiresAt,
          },
        });
      });

      await this.emailDelivery.sendPasswordResetEmail({
        userId: user.id,
        toEmail: user.email,
        displayName: user.displayName,
        resetToken: rawToken,
        expiresAt,
        correlationId,
      });

      await this.securityAudit.record({
        eventCategory: 'AUTH_PASSWORD_RESET_REQUESTED',
        outcome: 'ALLOWED',
        reasonCode: 'PASSWORD_RESET_TOKEN_ISSUED',
        correlationId,
        userId: user.id,
      });
    }

    return {
      message:
        'If an active account matches that email address, password reset instructions have been sent.',
    };
  }

  async resetPassword(
    input: ResetPasswordRequest,
    res: Response,
    correlationId: string,
  ): Promise<AuthMessagePayload> {
    this.prismaService.ensureConfigured();
    const tokenHash = hashOpaqueToken(input.token.trim());
    const now = new Date();

    const result = await this.prismaService.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<LockedPasswordResetTokenRow[]>`
        SELECT id, user_id, expires_at, consumed_at, revoked_at
        FROM "password_reset_tokens"
        WHERE "token_hash" = ${tokenHash}
        FOR UPDATE
      `;
      const tokenRow = rows[0];
      if (
        !tokenRow ||
        tokenRow.consumed_at !== null ||
        tokenRow.revoked_at !== null ||
        tokenRow.expires_at <= now
      ) {
        return null;
      }

      const user = await tx.user.findUnique({ where: { id: tokenRow.user_id } });
      if (!user || user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
        return null;
      }

      this.passwordHasher.assertPasswordNotContextualOrCommon(input.newPassword, {
        email: user.email,
        displayName: user.displayName,
      });

      const newHash = await this.passwordHasher.hashPassword(input.newPassword);

      await tx.passwordResetToken.update({
        where: { id: tokenRow.id },
        data: { consumedAt: now },
      });

      await tx.userCredential.upsert({
        where: { userId: user.id },
        update: { passwordHash: newHash, passwordUpdatedAt: now },
        create: { userId: user.id, passwordHash: newHash, passwordUpdatedAt: now },
      });

      await this.revokeAllUserSessionsInTx(tx, user.id, 'PASSWORD_RESET', now);
      return user.id;
    });

    if (!result) {
      await this.securityAudit.record({
        eventCategory: 'AUTHORIZATION_FAILURE',
        outcome: 'DENIED',
        reasonCode: 'INVALID_OR_EXPIRED_RESET_TOKEN',
        correlationId,
      });
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Password reset token is invalid or has expired.',
      });
    }

    this.authCookieService.clearSessionCookies(res);

    await this.securityAudit.record({
      eventCategory: 'AUTH_PASSWORD_RESET_COMPLETED',
      outcome: 'ALLOWED',
      reasonCode: 'PASSWORD_RESET_COMPLETED',
      correlationId,
      userId: result,
    });

    return {
      message: 'Password has been reset successfully. Please sign in with your new password.',
    };
  }

  async listSessions(principal: AuthenticatedPrincipal): Promise<AuthSessionSummary[]> {
    this.prismaService.ensureConfigured();
    const now = new Date();
    const sessions = await this.prismaService.authSession.findMany({
      where: {
        userId: principal.userId,
        status: 'ACTIVE',
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { lastUsedAt: 'desc' },
    });

    return sessions.map((session) => toSessionSummary(session, principal.authSessionId));
  }

  async revokeSession(
    principal: AuthenticatedPrincipal,
    sessionId: string,
    res: Response,
    correlationId: string,
  ): Promise<AuthMessagePayload> {
    this.prismaService.ensureConfigured();
    if (!isValidUuid(sessionId)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Invalid session identifier.',
      });
    }

    const session = await this.prismaService.authSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.userId !== principal.userId) {
      await this.securityAudit.record({
        eventCategory: 'AUTHORIZATION_FAILURE',
        outcome: 'DENIED',
        reasonCode: 'UNAUTHORIZED_SESSION_REVOCATION',
        correlationId,
        userId: principal.userId,
        metadata: { targetSessionId: sessionId },
      });
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Session not found.',
      });
    }

    const now = new Date();
    await this.prismaService.$transaction(async (tx) => {
      await tx.authSession.updateMany({
        where: { id: session.id, userId: principal.userId, revokedAt: null },
        data: {
          status: 'REVOKED',
          revokedAt: now,
          revokedReason: 'USER_SESSION_REVOKED',
        },
      });
      await tx.refreshToken.updateMany({
        where: { sessionId: session.id, revokedAt: null },
        data: { revokedAt: now },
      });
    });

    if (principal.authSessionId === session.id) {
      this.authCookieService.clearSessionCookies(res);
    }

    await this.securityAudit.record({
      eventCategory: 'AUTH_SESSION_REVOKED',
      outcome: 'ALLOWED',
      reasonCode: 'SESSION_REVOKED',
      correlationId,
      userId: principal.userId,
      metadata: { sessionId: session.id },
    });

    return { message: 'Session revoked successfully.' };
  }

  async logout(
    principal: AuthenticatedPrincipal,
    res: Response,
    correlationId: string,
  ): Promise<AuthMessagePayload> {
    this.prismaService.ensureConfigured();
    if (principal.authSessionId) {
      const now = new Date();
      await this.prismaService.$transaction(async (tx) => {
        await tx.authSession.updateMany({
          where: { id: principal.authSessionId, userId: principal.userId, revokedAt: null },
          data: {
            status: 'REVOKED',
            revokedAt: now,
            revokedReason: 'USER_LOGOUT',
          },
        });
        await tx.refreshToken.updateMany({
          where: { sessionId: principal.authSessionId, revokedAt: null },
          data: { revokedAt: now },
        });
      });
    }

    this.authCookieService.clearSessionCookies(res);

    await this.securityAudit.record({
      eventCategory: 'AUTH_LOGOUT',
      outcome: 'ALLOWED',
      reasonCode: 'LOGOUT_CURRENT_SESSION',
      correlationId,
      userId: principal.userId,
      metadata: { sessionId: principal.authSessionId ?? null },
    });

    return { message: 'Signed out successfully.' };
  }

  async logoutAll(
    principal: AuthenticatedPrincipal,
    res: Response,
    correlationId: string,
  ): Promise<AuthMessagePayload> {
    this.prismaService.ensureConfigured();
    const now = new Date();

    await this.prismaService.$transaction(async (tx) => {
      await this.revokeAllUserSessionsInTx(tx, principal.userId, 'LOGOUT_ALL_DEVICES', now);
    });

    this.authCookieService.clearSessionCookies(res);

    await this.securityAudit.record({
      eventCategory: 'AUTH_LOGOUT',
      outcome: 'ALLOWED',
      reasonCode: 'LOGOUT_ALL_DEVICES',
      correlationId,
      userId: principal.userId,
    });

    return { message: 'Signed out from all active sessions.' };
  }

  async listUserMemberships(userId: string): Promise<AuthMembershipSummary[]> {
    const rows = await this.prismaService.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
      return tx.$queryRaw<RawUserMembershipRow[]>`
        SELECT
          membership_id,
          tenant_id,
          tenant_name,
          tenant_slug,
          tenant_status::text,
          membership_status::text,
          joined_at,
          roles_json
        FROM public.dcam_list_authenticated_user_memberships()
      `;
    });

    return rows.map((row) => {
      const parsedRoles =
        typeof row.roles_json === 'string'
          ? (JSON.parse(row.roles_json) as Array<{
              id: string;
              slug: string;
              name: string;
              scope: RoleScope;
            }>)
          : (row.roles_json ?? []);

      return {
        membershipId: row.membership_id,
        tenantId: row.tenant_id,
        tenantName: row.tenant_name,
        tenantSlug: row.tenant_slug,
        tenantStatus: row.tenant_status,
        membershipStatus: row.membership_status,
        joinedAt: row.joined_at ? new Date(row.joined_at).toISOString() : null,
        roles: parsedRoles,
      };
    });
  }

  private async resolveActivePermissions(
    principal: AuthenticatedPrincipal,
    activeTenantId: string | null,
    correlationId: string,
  ): Promise<string[]> {
    if (!activeTenantId) {
      return [];
    }

    try {
      const authorizedContext = await this.tenantMembershipService.validateAndCreateContext({
        principal,
        requestedTenantId: activeTenantId,
        correlationId,
      });
      const evaluated = await this.rbacEvaluation.evaluateForContext(authorizedContext);
      return [...evaluated.permissions];
    } catch {
      return [];
    }
  }

  private async mintAccessToken(params: {
    userId: string;
    sessionId: string;
    activeTenantId: string | null;
  }): Promise<string> {
    const authConfig = this.getAuthConfig();
    const payload: AccessTokenJwtPayload = {
      sub: params.userId,
      sid: params.sessionId,
      jti: randomUUID(),
      tid: params.activeTenantId,
      typ: 'access',
    };

    return this.jwtService.signAsync(payload, {
      secret: authConfig.jwtSecret,
      expiresIn: authConfig.accessTtlSeconds,
      issuer: authConfig.jwtIssuer,
      audience: authConfig.jwtAudience,
    });
  }

  private async revokeAllUserSessionsInTx(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    userId: string,
    reason: string,
    now: Date,
  ): Promise<void> {
    const sessions = await tx.authSession.findMany({
      where: { userId, revokedAt: null },
      select: { id: true },
    });

    if (sessions.length === 0) {
      return;
    }

    const sessionIds = sessions.map((s) => s.id);
    await tx.authSession.updateMany({
      where: { id: { in: sessionIds }, revokedAt: null },
      data: {
        status: 'REVOKED',
        revokedAt: now,
        revokedReason: reason,
      },
    });

    await tx.refreshToken.updateMany({
      where: { sessionId: { in: sessionIds }, revokedAt: null },
      data: { revokedAt: now },
    });
  }
}

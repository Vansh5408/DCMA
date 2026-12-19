import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import type { AuthConfig } from '../config/configuration.js';
import { SecurityAuditModule } from './audit/security-audit.module.js';
import { AUTH_PRINCIPAL_RESOLVER } from './auth-principal.contract.js';
import { JwtAuthStrategy } from './auth-session/jwt-auth.strategy.js';
import { SessionJwtPrincipalResolver } from './auth-session/session-jwt-principal.resolver.js';
import { SessionJwtValidationService } from './auth-session/session-jwt-validation.service.js';
import { TenantContextResolverService } from './context/tenant-context-resolver.service.js';
import { TenantContextMiddleware } from './context/tenant-context.middleware.js';
import { TenantContextService } from './context/tenant-context.service.js';
import { PasswordHasherService } from './crypto/password-hasher.service.js';
import { AuthenticationGuard } from './guards/authentication.guard.js';
import { PermissionsGuard } from './guards/permissions.guard.js';
import { TenantContextGuard } from './guards/tenant-context.guard.js';
import { AuthCookieService } from './http/auth-cookie.service.js';
import { CsrfProtectionService } from './http/csrf-protection.service.js';
import { TenantMembershipService } from './membership/tenant-membership.service.js';
import { RbacEvaluationService } from './rbac/rbac-evaluation.service.js';

@Global()
@Module({
  imports: [
    SecurityAuditModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const auth = configService.get<AuthConfig>('auth');
        if (!auth) {
          throw new Error('AuthConfig must be initialized before JwtModule.');
        }
        return {
          secret: auth.jwtSecret,
          signOptions: {
            expiresIn: auth.accessTtlSeconds,
            issuer: auth.jwtIssuer,
            audience: auth.jwtAudience,
          },
        };
      },
    }),
  ],
  providers: [
    PasswordHasherService,
    AuthCookieService,
    CsrfProtectionService,
    SessionJwtValidationService,
    JwtAuthStrategy,
    SessionJwtPrincipalResolver,
    TenantContextService,
    TenantContextMiddleware,
    TenantMembershipService,
    TenantContextResolverService,
    RbacEvaluationService,
    AuthenticationGuard,
    TenantContextGuard,
    PermissionsGuard,
    {
      provide: AUTH_PRINCIPAL_RESOLVER,
      useExisting: SessionJwtPrincipalResolver,
    },
  ],
  exports: [
    SecurityAuditModule,
    PassportModule,
    JwtModule,
    PasswordHasherService,
    AuthCookieService,
    CsrfProtectionService,
    SessionJwtValidationService,
    SessionJwtPrincipalResolver,
    TenantContextService,
    TenantContextMiddleware,
    TenantMembershipService,
    TenantContextResolverService,
    RbacEvaluationService,
    AuthenticationGuard,
    TenantContextGuard,
    PermissionsGuard,
    AUTH_PRINCIPAL_RESOLVER,
  ],
})
export class SecurityModule {}

import { Global, Module } from '@nestjs/common';
import { SecurityAuditModule } from './audit/security-audit.module.js';
import {
  AUTH_PRINCIPAL_RESOLVER,
  UnconfiguredAuthPrincipalResolver,
} from './auth-principal.contract.js';
import { TenantContextResolverService } from './context/tenant-context-resolver.service.js';
import { TenantContextMiddleware } from './context/tenant-context.middleware.js';
import { TenantContextService } from './context/tenant-context.service.js';
import { TenantContextGuard } from './guards/tenant-context.guard.js';
import { TenantMembershipService } from './membership/tenant-membership.service.js';

@Global()
@Module({
  imports: [SecurityAuditModule],
  providers: [
    TenantContextService,
    TenantContextMiddleware,
    TenantMembershipService,
    TenantContextResolverService,
    TenantContextGuard,
    UnconfiguredAuthPrincipalResolver,
    {
      provide: AUTH_PRINCIPAL_RESOLVER,
      useExisting: UnconfiguredAuthPrincipalResolver,
    },
  ],
  exports: [
    SecurityAuditModule,
    TenantContextService,
    TenantContextMiddleware,
    TenantMembershipService,
    TenantContextResolverService,
    TenantContextGuard,
    AUTH_PRINCIPAL_RESOLVER,
  ],
})
export class SecurityModule {}

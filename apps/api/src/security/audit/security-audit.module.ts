import { Global, Module } from '@nestjs/common';
import { OrganizationAuditService } from './organization-audit.service.js';
import { SecurityAuditService } from './security-audit.service.js';
import { SECURITY_AUDIT_SINK } from './security-audit.types.js';

@Global()
@Module({
  providers: [
    {
      provide: SECURITY_AUDIT_SINK,
      useValue: null,
    },
    SecurityAuditService,
    OrganizationAuditService,
  ],
  exports: [SecurityAuditService, OrganizationAuditService, SECURITY_AUDIT_SINK],
})
export class SecurityAuditModule {}

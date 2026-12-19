import { Global, Module } from '@nestjs/common';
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
  ],
  exports: [SecurityAuditService, SECURITY_AUDIT_SINK],
})
export class SecurityAuditModule {}

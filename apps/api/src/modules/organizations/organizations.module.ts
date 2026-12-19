import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ORGANIZATION_NOTIFICATION_PROVIDER } from './notifications/organization-notification.contract.js';
import { OrganizationNotificationService } from './notifications/organization-notification.service.js';
import { OrganizationsController } from './organizations.controller.js';
import { OrganizationsService } from './organizations.service.js';

@Module({
  imports: [AuthModule],
  controllers: [OrganizationsController],
  providers: [
    {
      provide: ORGANIZATION_NOTIFICATION_PROVIDER,
      useValue: null,
    },
    OrganizationNotificationService,
    OrganizationsService,
  ],
  exports: [
    OrganizationsService,
    OrganizationNotificationService,
    ORGANIZATION_NOTIFICATION_PROVIDER,
  ],
})
export class OrganizationsModule {}

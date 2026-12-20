import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { RbacModule } from '../rbac/rbac.module.js';
import { InvitationAcceptController } from './controllers/invitation-accept.controller.js';
import { InvitationsController } from './controllers/invitations.controller.js';
import { MembersController } from './controllers/members.controller.js';
import { OrganizationRolesController } from './controllers/organization-roles.controller.js';
import { IamService } from './iam.service.js';
import { IAM_EMAIL_PROVIDER } from './notifications/iam-notification.contract.js';
import { IamNotificationService } from './notifications/iam-notification.service.js';
import { InvitationQueueService } from './queue/invitation-queue.service.js';

@Module({
  imports: [AuthModule, RbacModule],
  controllers: [
    MembersController,
    InvitationsController,
    InvitationAcceptController,
    OrganizationRolesController,
  ],
  providers: [
    {
      provide: IAM_EMAIL_PROVIDER,
      useValue: null,
    },
    IamNotificationService,
    InvitationQueueService,
    IamService,
  ],
  exports: [IamService, IamNotificationService, InvitationQueueService, IAM_EMAIL_PROVIDER],
})
export class IamModule {}

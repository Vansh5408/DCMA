import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../../config/configuration.js';
import {
  IAM_EMAIL_PROVIDER,
  type IamEmailDeliveryResult,
  type IamEmailProvider,
  type SendMembershipNotificationInput,
  type SendOrganizationInvitationEmailInput,
} from './iam-notification.contract.js';

export interface DevelopmentIamOutboxItem {
  readonly kind:
    'organization_invitation' | 'membership_status_changed' | 'membership_roles_changed';
  readonly organizationId: string;
  readonly toEmail: string;
  readonly invitationId?: string;
  readonly targetMembershipId?: string;
  readonly token?: string;
  readonly resendCount?: number;
  readonly summary: string;
  readonly correlationId: string;
  readonly queuedAt: Date;
}

const MAX_DEV_OUTBOX_ITEMS = 100;

@Injectable()
export class IamNotificationService {
  private readonly logger = new Logger(IamNotificationService.name);
  private readonly devOutbox: DevelopmentIamOutboxItem[] = [];

  constructor(
    private readonly configService: ConfigService,
    @Optional()
    @Inject(IAM_EMAIL_PROVIDER)
    private readonly externalProvider?: IamEmailProvider | null,
  ) {}

  hasConfiguredEmailProvider(): boolean {
    return Boolean(this.externalProvider?.isConfigured());
  }

  async dispatchInvitationEmail(
    input: SendOrganizationInvitationEmailInput,
  ): Promise<IamEmailDeliveryResult> {
    if (this.externalProvider?.isConfigured()) {
      try {
        return await this.externalProvider.sendOrganizationInvitation(input);
      } catch (error) {
        this.logger.warn({
          organizationId: input.organizationId,
          invitationId: input.invitationId,
          correlationId: input.correlationId,
          reason: error instanceof Error ? error.message : 'Invitation email dispatch failed',
        });
        return { delivered: false, mode: 'provider' };
      }
    }

    const nodeEnv = this.configService.get<AppConfig['nodeEnv']>('nodeEnv') ?? 'development';
    if (nodeEnv === 'production' || nodeEnv === 'staging') {
      this.logger.warn({
        organizationId: input.organizationId,
        invitationId: input.invitationId,
        correlationId: input.correlationId,
        status: 'invitation_email_provider_unconfigured',
      });
      return { delivered: false, mode: 'unconfigured' };
    }

    this.pushOutbox({
      kind: 'organization_invitation',
      organizationId: input.organizationId,
      toEmail: input.toEmail,
      invitationId: input.invitationId,
      token: input.invitationToken,
      resendCount: input.resendCount,
      summary: `Invitation to join "${input.organizationName}" with roles: ${input.roleNames.join(', ')}`,
      correlationId: input.correlationId,
      queuedAt: new Date(),
    });

    this.logger.debug({
      organizationId: input.organizationId,
      invitationId: input.invitationId,
      resendCount: input.resendCount,
      correlationId: input.correlationId,
      message: '[DEV-ONLY] Organization invitation queued in test sink (SMTP unconfigured).',
    });

    return { delivered: false, mode: 'development_sink' };
  }

  async dispatchMembershipNotification(
    input: SendMembershipNotificationInput,
  ): Promise<IamEmailDeliveryResult> {
    if (this.externalProvider?.isConfigured() && this.externalProvider.sendMembershipNotification) {
      try {
        return await this.externalProvider.sendMembershipNotification(input);
      } catch (error) {
        this.logger.warn({
          organizationId: input.organizationId,
          targetMembershipId: input.targetMembershipId,
          correlationId: input.correlationId,
          reason: error instanceof Error ? error.message : 'Membership notification failed',
        });
        return { delivered: false, mode: 'provider' };
      }
    }

    const nodeEnv = this.configService.get<AppConfig['nodeEnv']>('nodeEnv') ?? 'development';
    if (nodeEnv === 'production' || nodeEnv === 'staging') {
      return { delivered: false, mode: 'unconfigured' };
    }

    this.pushOutbox({
      kind:
        input.kind === 'status_changed' ? 'membership_status_changed' : 'membership_roles_changed',
      organizationId: input.organizationId,
      toEmail: input.toEmail,
      targetMembershipId: input.targetMembershipId,
      summary: input.summary,
      correlationId: input.correlationId,
      queuedAt: new Date(),
    });

    return { delivered: false, mode: 'development_sink' };
  }

  /**
   * Test-only inspection helper (never exposed via HTTP controllers).
   */
  getOutboxForTesting(): readonly DevelopmentIamOutboxItem[] {
    const nodeEnv = this.configService.get<AppConfig['nodeEnv']>('nodeEnv') ?? 'development';
    if (nodeEnv !== 'test') {
      return [];
    }
    return [...this.devOutbox];
  }

  clearOutboxForTesting(): void {
    this.devOutbox.length = 0;
  }

  private pushOutbox(item: DevelopmentIamOutboxItem): void {
    this.devOutbox.push(item);
    if (this.devOutbox.length > MAX_DEV_OUTBOX_ITEMS) {
      this.devOutbox.shift();
    }
  }
}

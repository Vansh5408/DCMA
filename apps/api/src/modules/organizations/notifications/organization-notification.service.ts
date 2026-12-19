import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../../config/configuration.js';
import {
  ORGANIZATION_NOTIFICATION_PROVIDER,
  type OrganizationNotificationDeliveryResult,
  type OrganizationNotificationMessage,
  type OrganizationNotificationProvider,
} from './organization-notification.contract.js';

@Injectable()
export class OrganizationNotificationService {
  private readonly logger = new Logger(OrganizationNotificationService.name);
  private readonly developmentOutbox: OrganizationNotificationMessage[] = [];

  constructor(
    private readonly configService: ConfigService,
    @Optional()
    @Inject(ORGANIZATION_NOTIFICATION_PROVIDER)
    private readonly externalProvider?: OrganizationNotificationProvider | null,
  ) {}

  async publish(
    event: Omit<OrganizationNotificationMessage, 'timestamp'>,
  ): Promise<OrganizationNotificationDeliveryResult> {
    const message: OrganizationNotificationMessage = {
      ...event,
      timestamp: new Date().toISOString(),
    };

    if (this.externalProvider) {
      try {
        return await this.externalProvider.dispatch(message);
      } catch (err) {
        this.logger.warn({
          eventType: message.eventType,
          organizationId: message.organizationId,
          correlationId: message.correlationId,
          reason: err instanceof Error ? err.message : 'Notification dispatch error',
        });
        return { mode: 'provider', dispatched: false };
      }
    }

    const nodeEnv = this.configService.get<AppConfig['nodeEnv']>('nodeEnv') ?? 'development';
    if (nodeEnv === 'development' || nodeEnv === 'test') {
      this.developmentOutbox.push(message);
      if (this.developmentOutbox.length > 200) {
        this.developmentOutbox.shift();
      }
      return { mode: 'development_sink', dispatched: true };
    }

    this.logger.log({
      eventType: message.eventType,
      organizationId: message.organizationId,
      correlationId: message.correlationId,
      status: 'notification_provider_unconfigured',
    });

    return { mode: 'unconfigured', dispatched: false };
  }

  getOutboxForTesting(): readonly OrganizationNotificationMessage[] {
    const nodeEnv = this.configService.get<AppConfig['nodeEnv']>('nodeEnv') ?? 'development';
    if (nodeEnv !== 'test' && nodeEnv !== 'development') {
      return [];
    }
    return [...this.developmentOutbox];
  }

  clearOutboxForTesting(): void {
    this.developmentOutbox.length = 0;
  }
}

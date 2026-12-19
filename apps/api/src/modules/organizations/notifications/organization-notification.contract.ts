export type OrganizationNotificationEventType =
  | 'ORGANIZATION_CREATED'
  | 'ORGANIZATION_OWNERSHIP_TRANSFERRED'
  | 'ORGANIZATION_SUSPENDED'
  | 'ORGANIZATION_ARCHIVED'
  | 'ORGANIZATION_STATUS_CHANGED'
  | 'ORGANIZATION_SETTINGS_UPDATED';

export interface OrganizationNotificationMessage {
  readonly eventType: OrganizationNotificationEventType;
  readonly organizationId: string;
  readonly organizationName: string;
  readonly organizationSlug: string;
  readonly actorUserId: string;
  readonly correlationId: string;
  readonly timestamp: string;
  readonly summary: string;
}

export interface OrganizationNotificationDeliveryResult {
  readonly mode: 'provider' | 'development_sink' | 'unconfigured';
  readonly dispatched: boolean;
}

/**
 * Injection token for future enterprise email, Slack, webhook, or push adapters.
 */
export const ORGANIZATION_NOTIFICATION_PROVIDER = Symbol('ORGANIZATION_NOTIFICATION_PROVIDER');

export interface OrganizationNotificationProvider {
  dispatch(
    message: OrganizationNotificationMessage,
  ): Promise<OrganizationNotificationDeliveryResult> | OrganizationNotificationDeliveryResult;
}

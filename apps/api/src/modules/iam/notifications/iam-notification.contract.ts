export type IamEmailDeliveryMode =
  'provider' | 'queue_enqueued' | 'development_sink' | 'unconfigured';

export interface SendOrganizationInvitationEmailInput {
  readonly invitationId: string;
  readonly organizationId: string;
  readonly organizationName: string;
  readonly toEmail: string;
  readonly invitedByDisplayName: string;
  readonly roleNames: readonly string[];
  readonly invitationToken: string;
  readonly expiresAt: Date;
  readonly resendCount: number;
  readonly message?: string | null;
  readonly correlationId: string;
}

export interface SendMembershipNotificationInput {
  readonly organizationId: string;
  readonly organizationName: string;
  readonly targetMembershipId: string;
  readonly toEmail: string;
  readonly kind: 'status_changed' | 'roles_changed';
  readonly summary: string;
  readonly correlationId: string;
}

export interface IamEmailDeliveryResult {
  readonly delivered: boolean;
  readonly mode: IamEmailDeliveryMode;
}

export const IAM_EMAIL_PROVIDER = Symbol('IAM_EMAIL_PROVIDER');

export interface IamEmailProvider {
  isConfigured(): boolean;
  sendOrganizationInvitation(
    input: SendOrganizationInvitationEmailInput,
  ): Promise<IamEmailDeliveryResult>;
  sendMembershipNotification?(
    input: SendMembershipNotificationInput,
  ): Promise<IamEmailDeliveryResult>;
}

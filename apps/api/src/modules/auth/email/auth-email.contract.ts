export type EmailDeliveryMode = 'provider' | 'development_sink' | 'unconfigured';

export interface SendVerificationEmailInput {
  readonly userId: string;
  readonly toEmail: string;
  readonly displayName: string;
  readonly verificationToken: string;
  readonly expiresAt: Date;
  readonly correlationId: string;
}

export interface SendPasswordResetEmailInput {
  readonly userId: string;
  readonly toEmail: string;
  readonly displayName: string;
  readonly resetToken: string;
  readonly expiresAt: Date;
  readonly correlationId: string;
}

export interface EmailDeliveryResult {
  readonly delivered: boolean;
  readonly mode: EmailDeliveryMode;
}

export const AUTH_EMAIL_PROVIDER = Symbol('AUTH_EMAIL_PROVIDER');

export interface AuthEmailProvider {
  isConfigured(): boolean;
  sendVerificationEmail(input: SendVerificationEmailInput): Promise<EmailDeliveryResult>;
  sendPasswordResetEmail(input: SendPasswordResetEmailInput): Promise<EmailDeliveryResult>;
}

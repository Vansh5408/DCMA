import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfig } from '../../../config/configuration.js';
import {
  AUTH_EMAIL_PROVIDER,
  type AuthEmailProvider,
  type EmailDeliveryResult,
  type SendPasswordResetEmailInput,
  type SendVerificationEmailInput,
} from './auth-email.contract.js';

export interface DevelopmentEmailOutboxItem {
  readonly kind: 'email_verification' | 'password_reset';
  readonly userId: string;
  readonly toEmail: string;
  readonly token: string;
  readonly expiresAt: Date;
  readonly correlationId: string;
  readonly queuedAt: Date;
}

const MAX_DEV_OUTBOX_ITEMS = 50;

/**
 * Coordinates transactional auth email delivery via an external AuthEmailProvider when configured.
 * In development/test without SMTP configured, captures items in a bounded in-memory test buffer
 * without exposing raw tokens in logs or HTTP responses.
 * In staging/production without a provider, honestly reports unconfigured.
 */
@Injectable()
export class AuthEmailDeliveryService {
  private readonly logger = new Logger(AuthEmailDeliveryService.name);
  private readonly devOutbox: DevelopmentEmailOutboxItem[] = [];

  constructor(
    private readonly configService: ConfigService,
    @Optional()
    @Inject(AUTH_EMAIL_PROVIDER)
    private readonly externalProvider?: AuthEmailProvider | null,
  ) {}

  async sendVerificationEmail(input: SendVerificationEmailInput): Promise<EmailDeliveryResult> {
    if (this.externalProvider?.isConfigured()) {
      return this.externalProvider.sendVerificationEmail(input);
    }

    const nodeEnv = this.configService.get<AppConfig['nodeEnv']>('nodeEnv') ?? 'development';
    if (nodeEnv === 'production' || nodeEnv === 'staging') {
      this.logger.warn(
        { correlationId: input.correlationId, userId: input.userId },
        'Email verification requested, but no external email delivery provider is configured.',
      );
      return { delivered: false, mode: 'unconfigured' };
    }

    this.pushDevOutbox({
      kind: 'email_verification',
      userId: input.userId,
      toEmail: input.toEmail,
      token: input.verificationToken,
      expiresAt: input.expiresAt,
      correlationId: input.correlationId,
      queuedAt: new Date(),
    });

    this.logger.debug(
      { correlationId: input.correlationId, userId: input.userId },
      '[DEV-ONLY] Email verification token queued in local adapter (no SMTP provider configured).',
    );
    return { delivered: false, mode: 'development_sink' };
  }

  async sendPasswordResetEmail(input: SendPasswordResetEmailInput): Promise<EmailDeliveryResult> {
    if (this.externalProvider?.isConfigured()) {
      return this.externalProvider.sendPasswordResetEmail(input);
    }

    const nodeEnv = this.configService.get<AppConfig['nodeEnv']>('nodeEnv') ?? 'development';
    if (nodeEnv === 'production' || nodeEnv === 'staging') {
      this.logger.warn(
        { correlationId: input.correlationId, userId: input.userId },
        'Password reset requested, but no external email delivery provider is configured.',
      );
      return { delivered: false, mode: 'unconfigured' };
    }

    this.pushDevOutbox({
      kind: 'password_reset',
      userId: input.userId,
      toEmail: input.toEmail,
      token: input.resetToken,
      expiresAt: input.expiresAt,
      correlationId: input.correlationId,
      queuedAt: new Date(),
    });

    this.logger.debug(
      { correlationId: input.correlationId, userId: input.userId },
      '[DEV-ONLY] Password reset token queued in local adapter (no SMTP provider configured).',
    );
    return { delivered: false, mode: 'development_sink' };
  }

  /**
   * Test-only inspection helper (never exposed via any HTTP controller).
   */
  getOutboxForTesting(): readonly DevelopmentEmailOutboxItem[] {
    const nodeEnv = this.configService.get<AppConfig['nodeEnv']>('nodeEnv') ?? 'development';
    if (nodeEnv !== 'test') {
      return [];
    }
    return [...this.devOutbox];
  }

  clearOutboxForTesting(): void {
    this.devOutbox.length = 0;
  }

  private pushDevOutbox(item: DevelopmentEmailOutboxItem): void {
    this.devOutbox.push(item);
    if (this.devOutbox.length > MAX_DEV_OUTBOX_ITEMS) {
      this.devOutbox.shift();
    }
  }
}

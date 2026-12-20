import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type ConnectionOptions, type Job, Queue, Worker } from 'bullmq';
import type { AuthConfig } from '../../../config/configuration.js';
import type {
  IamEmailDeliveryResult,
  SendOrganizationInvitationEmailInput,
} from '../notifications/iam-notification.contract.js';
import { IamNotificationService } from '../notifications/iam-notification.service.js';

export interface SealedInvitationEnvelope {
  readonly invitationId: string;
  readonly organizationId: string;
  readonly organizationName: string;
  readonly toEmail: string;
  readonly invitedByDisplayName: string;
  readonly roleNames: readonly string[];
  readonly encryptedToken: string;
  readonly expiresAtIso: string;
  readonly resendCount: number;
  readonly message?: string | null;
  readonly correlationId: string;
}

const INVITATION_QUEUE_NAME = 'dcam-iam-invitations';

function deriveAesKey(secret: string): Buffer {
  return createHash('sha256').update(`dcam:invite-queue:${secret}`, 'utf8').digest();
}

export function sealInvitationToken(rawToken: string, secret: string): string {
  const iv = randomBytes(12);
  const key = deriveAesKey(secret);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(rawToken, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

export function unsealInvitationToken(sealed: string, secret: string): string {
  const parts = sealed.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new Error('Malformed sealed invitation token envelope.');
  }
  const iv = Buffer.from(parts[0], 'base64url');
  const tag = Buffer.from(parts[1], 'base64url');
  const ciphertext = Buffer.from(parts[2], 'base64url');
  const key = deriveAesKey(secret);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function parseRedisConnection(redisUrl: string): ConnectionOptions {
  const parsed = new URL(redisUrl);
  const dbPath = parsed.pathname.replace('/', '').trim();
  const db = dbPath ? Number(dbPath) : 0;
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username || undefined,
    password: parsed.password || undefined,
    db: Number.isFinite(db) ? db : 0,
    maxRetriesPerRequest: null,
  };
}

/**
 * Coordinates idempotent invitation email delivery.
 * When REDIS_URL AND an external email provider are configured, uses BullMQ with AES-256-GCM
 * sealed token payloads and deterministic job IDs (`invite:<id>:v<resendCount>`) so retries
 * never send duplicate invitations and raw tokens are never logged or stored in plaintext.
 */
@Injectable()
export class InvitationQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InvitationQueueService.name);
  private readonly processedJobKeys = new Set<string>();
  private queue: Queue<SealedInvitationEnvelope> | null = null;
  private worker: Worker<SealedInvitationEnvelope> | null = null;

  constructor(
    private readonly configService: ConfigService,
    private readonly notificationService: IamNotificationService,
  ) {}

  async onModuleInit(): Promise<void> {
    const redisUrl = this.configService.get<string | null>('redisUrl');
    const nodeEnv = this.configService.get<string>('nodeEnv') ?? 'development';

    if (!redisUrl || nodeEnv === 'test') {
      return;
    }

    try {
      const connection = parseRedisConnection(redisUrl);
      const auth = this.configService.get<AuthConfig>('auth');
      if (!auth) {
        return;
      }

      this.queue = new Queue<SealedInvitationEnvelope>(INVITATION_QUEUE_NAME, {
        connection,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 2_000 },
          removeOnComplete: true,
          removeOnFail: { count: 100 },
        },
      });

      this.worker = new Worker<SealedInvitationEnvelope>(
        INVITATION_QUEUE_NAME,
        async (job: Job<SealedInvitationEnvelope>) => {
          const idempotencyKey = this.buildIdempotencyKey(
            job.data.invitationId,
            job.data.resendCount,
          );
          if (this.processedJobKeys.has(idempotencyKey)) {
            return;
          }

          const rawToken = unsealInvitationToken(job.data.encryptedToken, auth.jwtSecret);
          const result = await this.notificationService.dispatchInvitationEmail({
            invitationId: job.data.invitationId,
            organizationId: job.data.organizationId,
            organizationName: job.data.organizationName,
            toEmail: job.data.toEmail,
            invitedByDisplayName: job.data.invitedByDisplayName,
            roleNames: job.data.roleNames,
            invitationToken: rawToken,
            expiresAt: new Date(job.data.expiresAtIso),
            resendCount: job.data.resendCount,
            message: job.data.message,
            correlationId: job.data.correlationId,
          });

          if (!result.delivered && this.notificationService.hasConfiguredEmailProvider()) {
            throw new Error('Invitation email provider dispatch reported delivery failure.');
          }
          this.trackProcessedKey(idempotencyKey);
        },
        { connection },
      );

      this.worker.on('failed', (job, err) => {
        this.logger.warn({
          jobId: job?.id,
          invitationId: job?.data?.invitationId,
          correlationId: job?.data?.correlationId,
          reason: err.message,
        });
      });
    } catch (error) {
      this.logger.warn({
        reason: error instanceof Error ? error.message : 'Failed to initialize BullMQ worker',
      });
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close().catch(() => undefined);
      this.worker = null;
    }
    if (this.queue) {
      await this.queue.close().catch(() => undefined);
      this.queue = null;
    }
  }

  buildIdempotencyKey(invitationId: string, resendCount: number): string {
    return `invite:${invitationId}:v${resendCount}`;
  }

  async enqueueInvitation(
    input: SendOrganizationInvitationEmailInput,
  ): Promise<IamEmailDeliveryResult> {
    const idempotencyKey = this.buildIdempotencyKey(input.invitationId, input.resendCount);
    if (this.processedJobKeys.has(idempotencyKey)) {
      return {
        delivered: false,
        mode: this.notificationService.hasConfiguredEmailProvider()
          ? 'queue_enqueued'
          : 'unconfigured',
      };
    }

    if (this.queue && this.notificationService.hasConfiguredEmailProvider()) {
      const auth = this.configService.get<AuthConfig>('auth');
      if (auth) {
        await this.queue.add(
          'send-invitation',
          {
            invitationId: input.invitationId,
            organizationId: input.organizationId,
            organizationName: input.organizationName,
            toEmail: input.toEmail,
            invitedByDisplayName: input.invitedByDisplayName,
            roleNames: input.roleNames,
            encryptedToken: sealInvitationToken(input.invitationToken, auth.jwtSecret),
            expiresAtIso: input.expiresAt.toISOString(),
            resendCount: input.resendCount,
            message: input.message,
            correlationId: input.correlationId,
          },
          { jobId: idempotencyKey },
        );
        return { delivered: false, mode: 'queue_enqueued' };
      }
    }

    const result = await this.notificationService.dispatchInvitationEmail(input);
    this.trackProcessedKey(idempotencyKey);
    return result;
  }

  private trackProcessedKey(key: string): void {
    this.processedJobKeys.add(key);
    if (this.processedJobKeys.size > 2_000) {
      const oldest = this.processedJobKeys.values().next().value;
      if (oldest) {
        this.processedJobKeys.delete(oldest);
      }
    }
  }
}

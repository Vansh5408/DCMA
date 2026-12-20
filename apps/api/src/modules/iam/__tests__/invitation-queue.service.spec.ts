import type { ConfigService } from '@nestjs/config';
import { IamNotificationService } from '../notifications/iam-notification.service.js';
import {
  InvitationQueueService,
  sealInvitationToken,
  unsealInvitationToken,
} from '../queue/invitation-queue.service.js';

describe('InvitationQueueService & AES-256-GCM Token Envelope', () => {
  const secret = 'test-jwt-secret-minimum-32-characters-long';

  function makeConfig(nodeEnv: 'test' | 'production' = 'test'): ConfigService {
    return {
      get: (key: string) => {
        if (key === 'nodeEnv') return nodeEnv;
        if (key === 'redisUrl') return null;
        if (key === 'auth') return { jwtSecret: secret };
        return undefined;
      },
    } as unknown as ConfigService;
  }

  it('seals and unseals invitation tokens cleanly with AES-256-GCM and rejects tampering', () => {
    const rawToken = 'dcam_secret_invite_token_value_12345';
    const sealed = sealInvitationToken(rawToken, secret);

    expect(sealed).not.toContain(rawToken);
    expect(sealed.split('.')).toHaveLength(3);
    expect(unsealInvitationToken(sealed, secret)).toBe(rawToken);
    expect(() => unsealInvitationToken(`${sealed}tamper`, secret)).toThrow();
    expect(() => unsealInvitationToken(sealed, 'different-secret-minimum-32-chars!!')).toThrow();
  });

  it('records invitation in test-only dev outbox when SMTP is unconfigured without leaking tokens in production', async () => {
    const notifications = new IamNotificationService(makeConfig('test'), null);
    const queue = new InvitationQueueService(makeConfig('test'), notifications);

    const res1 = await queue.enqueueInvitation({
      invitationId: '11111111-1111-4111-8111-111111111111',
      organizationId: '22222222-2222-4222-8222-222222222222',
      organizationName: 'Equinix Core East',
      toEmail: 'engineer@dcam.io',
      invitedByDisplayName: 'Owner',
      roleNames: ['Operations Manager'],
      invitationToken: 'raw-secret-token-for-test-only',
      expiresAt: new Date(Date.now() + 86_400_000),
      resendCount: 0,
      correlationId: 'corr-1',
    });

    expect(res1).toEqual({ delivered: false, mode: 'development_sink' });
    expect(notifications.getOutboxForTesting()).toHaveLength(1);

    // Duplicate retry with same idempotency key does not dispatch twice
    const resDuplicate = await queue.enqueueInvitation({
      invitationId: '11111111-1111-4111-8111-111111111111',
      organizationId: '22222222-2222-4222-8222-222222222222',
      organizationName: 'Equinix Core East',
      toEmail: 'engineer@dcam.io',
      invitedByDisplayName: 'Owner',
      roleNames: ['Operations Manager'],
      invitationToken: 'raw-secret-token-for-test-only',
      expiresAt: new Date(Date.now() + 86_400_000),
      resendCount: 0,
      correlationId: 'corr-1',
    });

    expect(resDuplicate.delivered).toBe(false);
    expect(notifications.getOutboxForTesting()).toHaveLength(1);

    // Production mode with unconfigured provider returns 'unconfigured' and empty test outbox
    const prodNotifications = new IamNotificationService(makeConfig('production'), null);
    const prodQueue = new InvitationQueueService(makeConfig('production'), prodNotifications);
    const resProd = await prodQueue.enqueueInvitation({
      invitationId: '33333333-3333-4333-8333-333333333333',
      organizationId: '22222222-2222-4222-8222-222222222222',
      organizationName: 'Equinix Core East',
      toEmail: 'engineer@dcam.io',
      invitedByDisplayName: 'Owner',
      roleNames: ['Operations Manager'],
      invitationToken: 'raw-secret-token-prod',
      expiresAt: new Date(Date.now() + 86_400_000),
      resendCount: 0,
      correlationId: 'corr-2',
    });

    expect(resProd).toEqual({ delivered: false, mode: 'unconfigured' });
    expect(prodNotifications.getOutboxForTesting()).toEqual([]);
  });

  it('calls configured email provider cleanly when attached', async () => {
    let sentCount = 0;
    const notifications = new IamNotificationService(makeConfig('production'), {
      isConfigured: () => true,
      sendOrganizationInvitation: async () => {
        sentCount++;
        return { delivered: true, mode: 'provider' as const };
      },
    });
    const queue = new InvitationQueueService(makeConfig('test'), notifications);

    const res = await queue.enqueueInvitation({
      invitationId: '44444444-4444-4444-8444-444444444444',
      organizationId: '22222222-2222-4222-8222-222222222222',
      organizationName: 'Equinix Core East',
      toEmail: 'engineer@dcam.io',
      invitedByDisplayName: 'Owner',
      roleNames: ['NOC Engineer'],
      invitationToken: 'provider-token',
      expiresAt: new Date(Date.now() + 86_400_000),
      resendCount: 1,
      correlationId: 'corr-3',
    });

    expect(res).toEqual({ delivered: true, mode: 'provider' });
    expect(sentCount).toBe(1);
  });
});

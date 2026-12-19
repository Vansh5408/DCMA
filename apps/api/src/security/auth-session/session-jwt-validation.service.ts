import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedPrincipal } from '../auth-principal.contract.js';
import { isValidUuid } from '../context/tenant-context.types.js';
import type { AccessTokenJwtPayload } from './access-token.types.js';

export interface ValidatedSessionResult {
  readonly principal: AuthenticatedPrincipal;
  readonly csrfTokenHash: string | null;
}

const LAST_USED_UPDATE_INTERVAL_MS = 60_000;

@Injectable()
export class SessionJwtValidationService {
  constructor(private readonly prismaService: PrismaService) {}

  async validatePayload(
    payload: Partial<AccessTokenJwtPayload> | null | undefined,
    authMethod: 'cookie' | 'bearer',
  ): Promise<ValidatedSessionResult | null> {
    if (!payload || payload.typ !== 'access') {
      return null;
    }

    if (!isValidUuid(payload.sub) || !isValidUuid(payload.sid)) {
      return null;
    }

    if (!this.prismaService.isConfigured()) {
      return null;
    }

    const now = new Date();
    const session = await this.prismaService.authSession.findUnique({
      where: { id: payload.sid },
      include: {
        user: {
          select: {
            id: true,
            status: true,
            isPlatformAdmin: true,
          },
        },
      },
    });

    if (!session || session.userId !== payload.sub) {
      return null;
    }

    if (session.status !== 'ACTIVE' || session.revokedAt !== null || session.expiresAt <= now) {
      return null;
    }

    if (session.user.status !== 'ACTIVE') {
      return null;
    }

    if (now.getTime() - session.lastUsedAt.getTime() > LAST_USED_UPDATE_INTERVAL_MS) {
      await this.prismaService.authSession
        .updateMany({
          where: { id: session.id, status: 'ACTIVE', revokedAt: null },
          data: { lastUsedAt: now },
        })
        .catch(() => undefined);
    }

    return {
      principal: {
        userId: session.user.id,
        userStatus: session.user.status,
        actorType: 'USER',
        sessionTenantId: session.activeTenantId,
        authSessionId: session.id,
        authMethod,
        isPlatformAdmin: session.user.isPlatformAdmin,
      },
      csrfTokenHash: session.csrfTokenHash,
    };
  }
}

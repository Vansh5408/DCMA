import { type ExecutionContext, Inject, Injectable, Optional, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerException,
  ThrottlerGuard,
  type ThrottlerLimitDetail,
  type ThrottlerModuleOptions,
  type ThrottlerRequest,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import type { RequestWithId } from '../../common/middleware/request-id.middleware.js';
import { SecurityAuditService } from '../audit/security-audit.service.js';

export const AUTH_RATE_LIMIT_SCALE_KEY = 'dcam:auth_rate_limit_scale';

/**
 * Scales the module-level `AUTH_RATE_LIMIT_MAX` ceiling proportionally on sensitive endpoints
 * (for example `0.5` on registration/reset and `0.75` on login), always enforcing at least 1.
 */
export const AuthRateLimitScale = (scale: number) => SetMetadata(AUTH_RATE_LIMIT_SCALE_KEY, scale);

@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  @Optional()
  @Inject(SecurityAuditService)
  private readonly securityAudit?: SecurityAuditService;

  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    reflector: Reflector,
  ) {
    super(options, storageService, reflector);
  }

  protected override async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    const scale = this.reflector.getAllAndOverride<number>(AUTH_RATE_LIMIT_SCALE_KEY, [
      requestProps.context.getHandler(),
      requestProps.context.getClass(),
    ]);
    const effectiveLimit =
      typeof scale === 'number' && scale > 0 && scale < 1
        ? Math.max(1, Math.floor(requestProps.limit * scale))
        : requestProps.limit;

    return super.handleRequest({
      ...requestProps,
      limit: effectiveLimit,
    });
  }

  protected override async throwThrottlingException(
    context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    const request = context.switchToHttp().getRequest<RequestWithId>();
    await this.securityAudit?.record({
      eventCategory: 'RATE_LIMIT_EXCEEDED',
      outcome: 'DENIED',
      reasonCode: 'THROTTLE_LIMIT_REACHED',
      correlationId: request?.requestId ?? 'unknown',
      resource: request?.path,
      metadata: {
        limit: throttlerLimitDetail.limit,
        ttl: throttlerLimitDetail.ttl,
      },
    });
    throw new ThrottlerException('Too many requests. Please try again later.');
  }
}

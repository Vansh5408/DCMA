import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import type { AuthConfig } from '../../config/configuration.js';
import { AuthThrottlerGuard } from '../../security/http/auth-throttler.guard.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AUTH_EMAIL_PROVIDER } from './email/auth-email.contract.js';
import { AuthEmailDeliveryService } from './email/auth-email.service.js';

@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const auth = configService.get<AuthConfig>('auth');
        return [
          {
            name: 'default',
            ttl: auth?.rateLimitTtlMs ?? 60_000,
            limit: auth?.rateLimitMax ?? 20,
          },
        ];
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    {
      provide: AUTH_EMAIL_PROVIDER,
      useValue: null,
    },
    AuthEmailDeliveryService,
    AuthThrottlerGuard,
    AuthService,
  ],
  exports: [AuthService, AuthEmailDeliveryService, AUTH_EMAIL_PROVIDER],
})
export class AuthModule {}

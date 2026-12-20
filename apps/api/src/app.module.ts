import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import type { RequestWithId } from './common/middleware/request-id.middleware.js';
import { buildAppConfig } from './config/configuration.js';
import { validateApiEnv } from './config/env.schema.js';
import { PrismaModule } from './database/prisma.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { FacilitiesModule } from './modules/facilities/facilities.module.js';
import { FloorPlansModule } from './modules/floor-plans/floor-plans.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { IamModule } from './modules/iam/iam.module.js';
import { OrganizationsModule } from './modules/organizations/organizations.module.js';
import { RbacModule } from './modules/rbac/rbac.module.js';
import { AuthenticationGuard } from './security/guards/authentication.guard.js';
import { PermissionsGuard } from './security/guards/permissions.guard.js';
import { TenantContextGuard } from './security/guards/tenant-context.guard.js';
import { SecurityModule } from './security/security.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env.local', '.env'],
      validate: (rawEnv) => buildAppConfig(validateApiEnv(rawEnv)),
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const nodeEnv = configService.get<string>('nodeEnv') ?? 'development';
        const level = configService.get<string>('logLevel') ?? 'info';

        return {
          pinoHttp: {
            level,
            genReqId: (req) => (req as unknown as RequestWithId).requestId ?? 'unknown',
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'req.headers["x-api-key"]',
                'res.headers["set-cookie"]',
                '*.password',
                '*.token',
                '*.secret',
              ],
              censor: '[REDACTED]',
            },
            transport:
              nodeEnv === 'development'
                ? {
                    target: 'pino-pretty',
                    options: {
                      singleLine: true,
                      colorize: true,
                    },
                  }
                : undefined,
          },
        };
      },
    }),
    PrismaModule,
    SecurityModule,
    AuthModule,
    OrganizationsModule,
    RbacModule,
    IamModule,
    FacilitiesModule,
    FloorPlansModule,
    HealthModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: AuthenticationGuard,
    },
    {
      provide: APP_GUARD,
      useClass: TenantContextGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
  ],
})
export class AppModule {}

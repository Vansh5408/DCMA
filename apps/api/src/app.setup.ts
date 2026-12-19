import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor.js';
import { requestIdMiddleware } from './common/middleware/request-id.middleware.js';
import { createTenantContextMiddleware } from './security/context/tenant-context.middleware.js';
import { TenantContextService } from './security/context/tenant-context.service.js';

export function configureApp(app: INestApplication): void {
  const configService = app.get(ConfigService);
  const corsOrigins = configService.get<string[]>('corsOrigins') ?? ['http://localhost:3000'];
  const swaggerEnabled = configService.get<boolean>('swaggerEnabled') ?? false;
  const appVersion = configService.get<string>('appVersion') ?? '0.1.0';

  app.useLogger(app.get(Logger));
  app.use(cookieParser());
  app.use(requestIdMiddleware);

  try {
    const tenantContextService = app.get(TenantContextService, { strict: false });
    if (tenantContextService) {
      app.use(createTenantContextMiddleware(tenantContextService));
    }
  } catch {
    // Minimal test harnesses without SecurityModule omit tenant request scope binding.
  }

  app.use(
    helmet({
      contentSecurityPolicy: swaggerEnabled ? false : undefined,
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Request-Id',
      'X-Tenant-Id',
      'X-CSRF-Token',
    ],
    exposedHeaders: ['X-Request-Id'],
  });

  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());

  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('DCAM Enterprise API')
      .setDescription('Data Center Asset Management Platform REST API (Phase 1 Foundation)')
      .setVersion(appVersion)
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }
}

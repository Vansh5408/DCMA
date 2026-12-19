import { randomUUID } from 'node:crypto';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, RequestHandler, Response } from 'express';
import type { RequestWithId } from '../../common/middleware/request-id.middleware.js';
import { TenantContextService } from './tenant-context.service.js';

export function createTenantContextMiddleware(
  tenantContextService: TenantContextService,
): RequestHandler {
  return (req, _res, next) => {
    const request = req as RequestWithId;
    const correlationId = request.requestId ?? randomUUID();
    tenantContextService.runRequestScope(correlationId, () => {
      next();
    });
  };
}

@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
  constructor(private readonly tenantContextService: TenantContextService) {}

  use(req: RequestWithId, _res: Response, next: NextFunction): void {
    const correlationId = req.requestId ?? randomUUID();
    this.tenantContextService.runRequestScope(correlationId, () => {
      next();
    });
  }
}

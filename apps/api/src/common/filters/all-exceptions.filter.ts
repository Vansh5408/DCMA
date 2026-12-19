import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { type ApiErrorDetail, type ApiErrorResponse, ERROR_CODES } from '@dcam/contracts';
import type { Response } from 'express';
import { mapDatabaseError } from '../../database/database.utils.js';
import type { RequestWithId } from '../middleware/request-id.middleware.js';

interface HttpExceptionObject {
  code?: unknown;
  message?: unknown;
  details?: unknown;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithId>();

    const requestId = request.requestId ?? 'unknown';
    const path = request.originalUrl ?? request.url ?? '/';
    const timestamp = new Date().toISOString();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: string = ERROR_CODES.INTERNAL_ERROR;
    let message = 'An unexpected error occurred.';
    let details: ApiErrorDetail[] | undefined;

    const mappedException = mapDatabaseError(exception);
    const resolvedException = mappedException ?? exception;

    if (resolvedException instanceof HttpException) {
      status = resolvedException.getStatus();
      const body = resolvedException.getResponse();
      code = this.mapStatusToCode(status);

      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const record = body as HttpExceptionObject;
        if (typeof record.code === 'string') {
          code = record.code;
        }
        if (typeof record.message === 'string') {
          message = record.message;
        } else if (Array.isArray(record.message)) {
          message = 'Request validation failed.';
          details = record.message
            .filter((item): item is string => typeof item === 'string')
            .map((reason) => ({ reason }));
        }
        if (Array.isArray(record.details)) {
          details = record.details.filter(
            (item): item is ApiErrorDetail =>
              typeof item === 'object' &&
              item !== null &&
              typeof (item as ApiErrorDetail).reason === 'string',
          );
        }
      }
    } else {
      const errorMessage = exception instanceof Error ? exception.message : 'Unknown failure';
      this.logger.error({ requestId, path, err: errorMessage }, 'Unhandled API exception');
    }

    const payload: ApiErrorResponse = {
      error: {
        code,
        message,
        status,
        requestId,
        timestamp,
        path,
        ...(details && details.length > 0 ? { details } : {}),
      },
    };

    response.status(status).json(payload);
  }

  private mapStatusToCode(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return ERROR_CODES.VALIDATION_ERROR;
      case HttpStatus.UNAUTHORIZED:
        return ERROR_CODES.UNAUTHORIZED;
      case HttpStatus.FORBIDDEN:
        return ERROR_CODES.FORBIDDEN;
      case HttpStatus.NOT_FOUND:
        return ERROR_CODES.NOT_FOUND;
      case HttpStatus.CONFLICT:
        return ERROR_CODES.CONFLICT;
      case HttpStatus.TOO_MANY_REQUESTS:
        return ERROR_CODES.RATE_LIMITED;
      case HttpStatus.SERVICE_UNAVAILABLE:
        return ERROR_CODES.SERVICE_UNAVAILABLE;
      default:
        return ERROR_CODES.INTERNAL_ERROR;
    }
  }
}

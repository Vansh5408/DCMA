import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ERROR_CODES } from '@dcam/contracts';

const TENANT_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EMAIL_BASIC_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Normalizes a tenant slug (lowercase + trimmed) and validates strict URL-safe format.
 */
export function normalizeTenantSlug(rawSlug: string): string {
  const normalized = rawSlug.trim().toLowerCase();
  if (normalized.length < 2 || normalized.length > 100 || !TENANT_SLUG_REGEX.test(normalized)) {
    throw new BadRequestException({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Invalid tenant slug format.',
      details: [
        {
          field: 'slug',
          reason:
            'Slug must be 2-100 lowercase alphanumeric characters separated by single hyphens.',
        },
      ],
    });
  }
  return normalized;
}

/**
 * Normalizes a user email address (trimmed + lowercase) for deduplicated identity lookup.
 */
export function normalizeEmail(rawEmail: string): string {
  const normalized = rawEmail.trim().toLowerCase();
  if (normalized.length > 320 || !EMAIL_BASIC_REGEX.test(normalized)) {
    throw new BadRequestException({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Invalid email address format.',
      details: [{ field: 'email', reason: 'A valid normalized email address is required.' }],
    });
  }
  return normalized;
}

/**
 * Removes credentials from a PostgreSQL connection URL before logging.
 */
export function redactDatabaseUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.username) parsed.username = '***';
    if (parsed.password) parsed.password = '***';
    return parsed.toString();
  } catch {
    return '[REDACTED_DATABASE_URL]';
  }
}

interface ErrorWithCode {
  code?: unknown;
  message?: unknown;
  meta?: {
    target?: unknown;
    constraint?: unknown;
    field_name?: unknown;
  };
}

const CONNECTION_UNAVAILABLE_CODES = new Set([
  'P1000',
  'P1001',
  'P1002',
  'P1008',
  'P1017',
  'ECONNREFUSED',
  'ENOTFOUND',
  'ETIMEDOUT',
  'ECONNRESET',
  '57P01',
  '08006',
  '08001',
]);

/**
 * Maps Prisma / PostgreSQL driver errors to safe HTTP exceptions without exposing raw SQL or credentials.
 */
export function mapDatabaseError(error: unknown): HttpException | null {
  if (error instanceof HttpException) {
    return error;
  }

  if (typeof error !== 'object' || error === null) {
    return null;
  }

  const candidate = error as ErrorWithCode;
  const code = typeof candidate.code === 'string' ? candidate.code : '';

  // Unique constraint violation (Prisma P2002 / Postgres 23505)
  if (code === 'P2002' || code === '23505') {
    return new ConflictException({
      code: ERROR_CODES.CONFLICT,
      message: 'A record with the provided unique identifier already exists.',
    });
  }

  // Foreign key violation (Prisma P2003 / Postgres 23503)
  if (code === 'P2003' || code === '23503') {
    return new BadRequestException({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Referenced parent record does not exist or restricts this operation.',
    });
  }

  // Check constraint violation (Postgres 23514)
  if (code === '23514') {
    return new BadRequestException({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Data violates database integrity constraints.',
    });
  }

  // Value length overflow (Prisma P2000 / Postgres 22001)
  if (code === 'P2000' || code === '22001') {
    return new BadRequestException({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Input exceeds maximum allowed column length.',
    });
  }

  // Record not found on update/delete (Prisma P2025)
  if (code === 'P2025') {
    return new NotFoundException({
      code: ERROR_CODES.NOT_FOUND,
      message: 'Requested database record was not found.',
    });
  }

  if (CONNECTION_UNAVAILABLE_CODES.has(code)) {
    return new ServiceUnavailableException({
      code: ERROR_CODES.SERVICE_UNAVAILABLE,
      message: 'Database service is temporarily unavailable.',
    });
  }

  return null;
}

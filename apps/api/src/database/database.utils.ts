import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ERROR_CODES } from '@dcam/contracts';
import { PG_SQLSTATE } from './rls.constants.js';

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

interface DriverAdapterCause {
  code?: unknown;
  kind?: unknown;
  cause?: DriverAdapterCause;
}

interface ErrorWithCode {
  code?: unknown;
  message?: unknown;
  cause?: DriverAdapterCause;
  meta?: {
    code?: unknown;
    target?: unknown;
    constraint?: unknown;
    field_name?: unknown;
    driverAdapterError?: {
      cause?: DriverAdapterCause;
    };
  };
}

const DRIVER_KIND_TO_SQLSTATE: Record<string, string> = {
  UniqueConstraintViolation: PG_SQLSTATE.UNIQUE_VIOLATION,
  ForeignKeyConstraintViolation: PG_SQLSTATE.FOREIGN_KEY_VIOLATION,
  RestrictViolation: PG_SQLSTATE.RESTRICT_VIOLATION,
  TransactionWriteConflict: PG_SQLSTATE.SERIALIZATION_FAILURE,
  DatabaseNotReachable: 'ECONNREFUSED',
  ConnectionClosed: 'ECONNRESET',
  SocketTimeout: 'ETIMEDOUT',
  TooManyConnections: '53300',
};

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
  '53300',
  '57P01',
  '08006',
  '08001',
]);

function extractCauseCode(cause: DriverAdapterCause | undefined, depth = 0): string | null {
  if (!cause || typeof cause !== 'object' || depth > 3) {
    return null;
  }
  if (typeof cause.code === 'string' && cause.code.length > 0) {
    return cause.code;
  }
  if (typeof cause.kind === 'string' && cause.kind in DRIVER_KIND_TO_SQLSTATE) {
    return DRIVER_KIND_TO_SQLSTATE[cause.kind] ?? null;
  }
  return extractCauseCode(cause.cause, depth + 1);
}

/**
 * Extracts a Prisma error code or underlying PostgreSQL SQLSTATE from Prisma / adapter-pg errors.
 */
export function extractDatabaseErrorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }

  const candidate = error as ErrorWithCode;
  const adapterCode = extractCauseCode(candidate.meta?.driverAdapterError?.cause);
  if (adapterCode) {
    return adapterCode;
  }

  if (typeof candidate.meta?.code === 'string' && candidate.meta.code.length > 0) {
    return candidate.meta.code;
  }

  const nestedCauseCode = extractCauseCode(candidate.cause);
  if (nestedCauseCode) {
    return nestedCauseCode;
  }

  if (typeof candidate.code === 'string' && candidate.code.length > 0) {
    return candidate.code;
  }

  return null;
}

/**
 * Returns true if the error represents a PostgreSQL insufficient_privilege / RLS policy violation (42501).
 */
export function isRlsPolicyViolationError(error: unknown): boolean {
  const code = extractDatabaseErrorCode(error);
  if (code === PG_SQLSTATE.INSUFFICIENT_PRIVILEGE) {
    return true;
  }

  if (typeof error === 'object' && error !== null) {
    const message = (error as ErrorWithCode).message;
    if (typeof message === 'string' && /row-level security policy/i.test(message)) {
      return true;
    }
  }

  return false;
}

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

  if (isRlsPolicyViolationError(error)) {
    return new ForbiddenException({
      code: ERROR_CODES.FORBIDDEN,
      message: 'Operation denied by database security policy.',
    });
  }

  const code = extractDatabaseErrorCode(error) ?? '';

  // Unique constraint violation (Prisma P2002 / Postgres 23505)
  if (code === 'P2002' || code === PG_SQLSTATE.UNIQUE_VIOLATION) {
    return new ConflictException({
      code: ERROR_CODES.CONFLICT,
      message: 'A record with the provided unique identifier already exists.',
    });
  }

  // Serialization or deadlock write conflict (Postgres 40001 / 40P01)
  if (code === PG_SQLSTATE.SERIALIZATION_FAILURE || code === PG_SQLSTATE.DEADLOCK_DETECTED) {
    return new ConflictException({
      code: ERROR_CODES.CONFLICT,
      message: 'Database transaction conflict; please retry.',
    });
  }

  // Foreign key / restrict violation (Prisma P2003 / Postgres 23503 / 23001)
  if (
    code === 'P2003' ||
    code === PG_SQLSTATE.FOREIGN_KEY_VIOLATION ||
    code === PG_SQLSTATE.RESTRICT_VIOLATION
  ) {
    return new BadRequestException({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Referenced parent record does not exist or restricts this operation.',
    });
  }

  // Check constraint or invalid UUID/text syntax violation (Postgres 23514 / 22P02)
  if (code === PG_SQLSTATE.CHECK_VIOLATION || code === PG_SQLSTATE.INVALID_TEXT_REPRESENTATION) {
    return new BadRequestException({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Data violates database integrity constraints.',
    });
  }

  // Value length overflow (Prisma P2000 / Postgres 22001)
  if (code === 'P2000' || code === PG_SQLSTATE.STRING_DATA_RIGHT_TRUNCATION) {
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

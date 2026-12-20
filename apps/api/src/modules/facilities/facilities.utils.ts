import { BadRequestException } from '@nestjs/common';
import { ERROR_CODES, SITE_ALLOWED_TRANSITIONS, type SiteStatus } from '@dcam/contracts';
import { isValidUuid } from '../../security/context/tenant-context.types.js';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{1,39}$/;

export function assertValidUuid(value: string, label: string): string {
  if (!isValidUuid(value)) {
    throw new BadRequestException({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: `Invalid ${label} identifier.`,
    });
  }
  return value.toLowerCase();
}

export function normalizeCode(raw: string): string {
  const code = raw.trim().toUpperCase();
  if (!CODE_PATTERN.test(code)) {
    throw new BadRequestException({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Facility code must be 2–40 uppercase letters, digits, hyphens, or underscores.',
    });
  }
  return code;
}

export function deriveSiteSlug(name: string, explicitSlug?: string): string {
  const base = (explicitSlug ?? name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/, '');

  if (base.length < 2 || !SLUG_PATTERN.test(base)) {
    throw new BadRequestException({
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Unable to derive a valid site URL slug; supply an alphanumeric slug explicitly.',
    });
  }
  return base;
}

export function toDecimalString(value: unknown, decimals: number): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const num = typeof value === 'number' ? value : Number(String(value));
  if (!Number.isFinite(num)) {
    return null;
  }
  return num.toFixed(decimals);
}

export function toNumber(value: unknown): number {
  if (typeof value === 'number') {
    return value;
  }
  const parsed = Number(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function toNullableIso(value: Date | string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  return toIso(value);
}

export function getAllowedNextSiteStatuses(status: SiteStatus): SiteStatus[] {
  return [...SITE_ALLOWED_TRANSITIONS[status]];
}

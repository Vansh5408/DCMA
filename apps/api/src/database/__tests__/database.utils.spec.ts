import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  extractDatabaseErrorCode,
  isRlsPolicyViolationError,
  mapDatabaseError,
  normalizeEmail,
  normalizeTenantSlug,
  redactDatabaseUrl,
} from '../database.utils.js';

describe('database.utils', () => {
  describe('normalizeEmail', () => {
    it('trims whitespace and lowercases valid email addresses', () => {
      expect(normalizeEmail('  Admin.Ops@DCAM.io  ')).toBe('admin.ops@dcam.io');
    });

    it('throws BadRequestException for invalid email addresses', () => {
      expect(() => normalizeEmail('not-an-email')).toThrow(BadRequestException);
      expect(() => normalizeEmail('missing-domain@')).toThrow(BadRequestException);
    });
  });

  describe('normalizeTenantSlug', () => {
    it('normalizes valid tenant slugs', () => {
      expect(normalizeTenantSlug('  Equinix-DC-01 ')).toBe('equinix-dc-01');
    });

    it('rejects slugs with spaces, underscores, or consecutive hyphens', () => {
      expect(() => normalizeTenantSlug('bad_slug')).toThrow(BadRequestException);
      expect(() => normalizeTenantSlug('bad--slug')).toThrow(BadRequestException);
      expect(() => normalizeTenantSlug('-leading')).toThrow(BadRequestException);
      expect(() => normalizeTenantSlug('a')).toThrow(BadRequestException);
    });
  });

  describe('redactDatabaseUrl', () => {
    it('masks username and password while preserving host and database name', () => {
      const redacted = redactDatabaseUrl(
        'postgresql://dcam_migrator:super_secret_pw@db.internal:5432/dcam_prod',
      );
      expect(redacted).not.toContain('super_secret_pw');
      expect(redacted).not.toContain('dcam_migrator');
      expect(redacted).toContain('db.internal:5432/dcam_prod');
    });
  });

  describe('mapDatabaseError', () => {
    it('maps Prisma and pg error codes to safe HTTP exceptions', () => {
      expect(mapDatabaseError({ code: 'P2002' })).toBeInstanceOf(ConflictException);
      expect(mapDatabaseError({ code: '23505' })).toBeInstanceOf(ConflictException);
      expect(mapDatabaseError({ code: 'P2003' })).toBeInstanceOf(BadRequestException);
      expect(mapDatabaseError({ code: '23514' })).toBeInstanceOf(BadRequestException);
      expect(mapDatabaseError({ code: 'P2025' })).toBeInstanceOf(NotFoundException);
      expect(mapDatabaseError({ code: 'ECONNREFUSED' })).toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(mapDatabaseError({ code: 'P1001' })).toBeInstanceOf(ServiceUnavailableException);
      expect(mapDatabaseError({ code: '42501' })).toBeInstanceOf(ForbiddenException);
      expect(mapDatabaseError({ code: '22P02' })).toBeInstanceOf(BadRequestException);
      expect(
        mapDatabaseError({
          code: 'P2010',
          meta: {
            driverAdapterError: {
              cause: { kind: 'postgres', code: '42501', message: 'rls violation' },
            },
          },
        }),
      ).toBeInstanceOf(ForbiddenException);
      expect(
        mapDatabaseError({
          meta: {
            driverAdapterError: {
              cause: { kind: 'TransactionWriteConflict' },
            },
          },
        }),
      ).toBeInstanceOf(ConflictException);
      expect(mapDatabaseError(new Error('generic'))).toBeNull();
    });

    it('extracts nested Prisma driver-adapter SQLSTATEs and detects RLS violations', () => {
      const rlsErr = {
        code: 'P2010',
        meta: {
          driverAdapterError: {
            cause: { kind: 'postgres', code: '42501' },
          },
        },
      };
      expect(extractDatabaseErrorCode(rlsErr)).toBe('42501');
      expect(isRlsPolicyViolationError(rlsErr)).toBe(true);
      expect(isRlsPolicyViolationError({ code: '23505' })).toBe(false);
    });
  });
});

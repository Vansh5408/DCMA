import { describe, expect, it } from 'vitest';
import {
  ALL_PERMISSION_KEYS,
  AcceptOrganizationInvitationRequestSchema,
  ApiErrorResponseSchema,
  CreateOrganizationInvitationRequestSchema,
  CreateOrganizationRequestSchema,
  CreateSiteRequestSchema,
  DCAM_PERMISSION_CATALOG,
  ERROR_CODES,
  HealthApiResponseSchema,
  ListOrganizationMembersQuerySchema,
  OrganizationSlugInputSchema,
  RegisterRequestSchema,
  SYSTEM_ROLE_TEMPLATES,
  UpdateMemberStatusRequestSchema,
  UpdateOrganizationSettingsRequestSchema,
  isValidIanaTimezone,
  normalizeOrganizationSlug,
} from '../index';

describe('DCAM Shared Contracts', () => {
  it('validates a compliant health API response envelope', () => {
    const payload = {
      data: {
        status: 'ok',
        service: 'dcam-api',
        version: '0.1.0',
        environment: 'development',
        timestamp: '2026-12-20T00:00:00.000Z',
        uptimeSeconds: 12.5,
        dependencies: {
          database: 'unconfigured',
          redis: 'unconfigured',
          storage: 'unconfigured',
        },
      },
      meta: {
        requestId: 'req-123',
        timestamp: '2026-12-20T00:00:00.000Z',
      },
    };

    const parsed = HealthApiResponseSchema.safeParse(payload);
    expect(parsed.success).toBe(true);
  });

  it('rejects missing error metadata on standard error envelopes', () => {
    const invalid = {
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Invalid payload',
        status: 400,
      },
    };

    const parsed = ApiErrorResponseSchema.safeParse(invalid);
    expect(parsed.success).toBe(false);
  });

  it('validates registration strong password policy and email normalization', () => {
    const valid = RegisterRequestSchema.safeParse({
      email: '  Admin.User@DCAM.io ',
      password: 'StrongPassword!99',
      displayName: 'Admin User',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe('admin.user@dcam.io');
    }

    const weak = RegisterRequestSchema.safeParse({
      email: 'user@dcam.io',
      password: 'weakpassword',
      displayName: 'User',
    });
    expect(weak.success).toBe(false);
  });

  it('ensures all 11 system role templates reference valid catalog permissions', () => {
    expect(SYSTEM_ROLE_TEMPLATES).toHaveLength(11);
    const keySet = new Set<string>(ALL_PERMISSION_KEYS);
    expect(keySet.size).toBe(DCAM_PERMISSION_CATALOG.length);

    for (const template of SYSTEM_ROLE_TEMPLATES) {
      for (const perm of template.permissions) {
        expect(keySet.has(perm)).toBe(true);
      }
    }
  });

  it('validates organization onboarding contracts, reserved slugs, and timezones', () => {
    expect(normalizeOrganizationSlug('  Equinix Metro DC #01  ')).toBe('equinix-metro-dc-01');
    expect(OrganizationSlugInputSchema.safeParse('admin').success).toBe(false);
    expect(OrganizationSlugInputSchema.safeParse('acme-dc-ops').success).toBe(true);

    expect(isValidIanaTimezone('America/New_York')).toBe(true);
    expect(isValidIanaTimezone('Mars/Olympus')).toBe(false);

    const parsed = CreateOrganizationRequestSchema.safeParse({
      name: 'Acme Colocation Group',
      organizationType: 'COLOCATION_PROVIDER',
      organizationCode: 'acme_dc1',
      country: 'United States',
      timezone: 'America/New_York',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.organizationCode).toBe('ACME_DC1');
    }

    const badSettings = UpdateOrganizationSettingsRequestSchema.safeParse({
      timezone: 'Invalid/Zone',
      defaultCurrency: 'USD',
    });
    expect(badSettings.success).toBe(false);
  });

  it('validates Module 03 IAM invitation, member query, and lifecycle contracts', () => {
    const invite = CreateOrganizationInvitationRequestSchema.safeParse({
      email: '  New.Engineer@DCAM.io ',
      roleIds: ['11111111-1111-4111-8111-111111111111'],
      message: 'Welcome to DCAM infrastructure team.',
    });
    expect(invite.success).toBe(true);
    if (invite.success) {
      expect(invite.data.email).toBe('new.engineer@dcam.io');
    }

    expect(AcceptOrganizationInvitationRequestSchema.safeParse({ token: 'short' }).success).toBe(
      false,
    );
    expect(
      UpdateMemberStatusRequestSchema.safeParse({ status: 'SUSPENDED', reason: 'hi' }).success,
    ).toBe(false);

    const memberQuery = ListOrganizationMembersQuerySchema.safeParse({
      page: '2',
      limit: '15',
      sortBy: 'lastActivityAt',
      sortOrder: 'desc',
    });
    expect(memberQuery.success).toBe(true);
  });

  it('validates Module 04 Site & Facility decimal precision, coordinates pairing, and capacity invariants', () => {
    const valid = CreateSiteRequestSchema.safeParse({
      name: 'Equinix Ashburn DC11',
      siteCode: 'dc-iad-11',
      siteType: 'COLOCATION_DATA_CENTER',
      country: 'United States',
      city: 'Ashburn',
      addressLine1: '21715 Filigree Court',
      latitude: 39.0156,
      longitude: -77.4593,
      totalAreaSqm: '12500.50',
      usableAreaSqm: 8400,
      totalPowerCapacityKw: '16000',
      availablePowerCapacityKw: '6400.25',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.siteCode).toBe('DC-IAD-11');
      expect(valid.data.totalPowerCapacityKw).toBe('16000.00');
      expect(valid.data.latitude).toBe('39.015600');
    }

    // Paired coordinates required & usable/available capacity cannot exceed totals
    expect(
      CreateSiteRequestSchema.safeParse({
        name: 'Bad Coords',
        siteCode: 'BAD1',
        siteType: 'EDGE_DATA_CENTER',
        country: 'DE',
        city: 'Frankfurt',
        addressLine1: 'Mainzer Landstrasse 10',
        latitude: 50.11,
      }).success,
    ).toBe(false);

    expect(
      CreateSiteRequestSchema.safeParse({
        name: 'Bad Capacity',
        siteCode: 'BAD2',
        siteType: 'ENTERPRISE_DATA_CENTER',
        country: 'US',
        city: 'Dallas',
        addressLine1: '100 Main St',
        totalPowerCapacityKw: 500,
        availablePowerCapacityKw: 650,
      }).success,
    ).toBe(false);
  });
});

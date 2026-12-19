import { z } from 'zod';
import { createApiSuccessSchema } from './api-response.js';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export const EmailSchema = z
  .string()
  .trim()
  .min(3, 'Email address is required.')
  .max(320, 'Email address must not exceed 320 characters.')
  .email('Enter a valid email address.')
  .transform((value) => value.toLowerCase());

export const StrongPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`)
  .max(PASSWORD_MAX_LENGTH, `Password must not exceed ${PASSWORD_MAX_LENGTH} characters.`)
  .refine((value) => /[a-z]/.test(value), 'Password must contain a lowercase letter.')
  .refine((value) => /[A-Z]/.test(value), 'Password must contain an uppercase letter.')
  .refine((value) => /[0-9]/.test(value), 'Password must contain a digit.')
  .refine((value) => /[^a-zA-Z0-9\s]/.test(value), 'Password must contain a special character.')
  .refine((value) => value.trim().length === value.length, {
    message: 'Password must not start or end with spaces.',
  });

export const RegisterRequestSchema = z
  .object({
    email: EmailSchema,
    password: StrongPasswordSchema,
    displayName: z
      .string()
      .trim()
      .min(2, 'Display name must be at least 2 characters.')
      .max(150, 'Display name must not exceed 150 characters.'),
  })
  .strict();

export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z
  .object({
    email: EmailSchema,
    password: z.string().min(1, 'Password is required.').max(PASSWORD_MAX_LENGTH),
    tenantId: z.uuid('Invalid organization identifier.').optional(),
  })
  .strict();

export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const ChangePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required.').max(PASSWORD_MAX_LENGTH),
    newPassword: StrongPasswordSchema,
  })
  .strict();

export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

export const ForgotPasswordRequestSchema = z
  .object({
    email: EmailSchema,
  })
  .strict();

export type ForgotPasswordRequest = z.infer<typeof ForgotPasswordRequestSchema>;

export const ResetPasswordRequestSchema = z
  .object({
    token: z.string().trim().min(16, 'Reset token is invalid.').max(512),
    newPassword: StrongPasswordSchema,
  })
  .strict();

export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;

export const RequestEmailVerificationSchema = z
  .object({
    email: EmailSchema.optional(),
  })
  .strict();

export type RequestEmailVerificationInput = z.infer<typeof RequestEmailVerificationSchema>;

export const ConfirmEmailVerificationSchema = z
  .object({
    token: z.string().trim().min(16, 'Verification token is invalid.').max(512),
  })
  .strict();

export type ConfirmEmailVerificationInput = z.infer<typeof ConfirmEmailVerificationSchema>;

export const SwitchTenantRequestSchema = z
  .object({
    tenantId: z.uuid('A valid tenantId UUID is required.'),
  })
  .strict();

export type SwitchTenantRequest = z.infer<typeof SwitchTenantRequestSchema>;

export const AuthUserProfileSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  normalizedEmail: z.email(),
  displayName: z.string(),
  accountStatus: z.enum(['PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED']),
  emailVerifiedAt: z.string().nullable(),
  isPlatformAdmin: z.boolean(),
  createdAt: z.string(),
});

export type AuthUserProfile = z.infer<typeof AuthUserProfileSchema>;

export const AuthMembershipSummarySchema = z.object({
  membershipId: z.uuid(),
  tenantId: z.uuid(),
  tenantName: z.string(),
  tenantSlug: z.string(),
  tenantStatus: z.enum(['PROVISIONING', 'ACTIVE', 'SUSPENDED', 'ARCHIVED']),
  membershipStatus: z.enum(['INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED']),
  joinedAt: z.string().nullable(),
  roles: z.array(
    z.object({
      id: z.uuid(),
      slug: z.string(),
      name: z.string(),
      scope: z.enum(['SYSTEM', 'TENANT']),
    }),
  ),
});

export type AuthMembershipSummary = z.infer<typeof AuthMembershipSummarySchema>;

export const AuthSessionSummarySchema = z.object({
  id: z.uuid(),
  status: z.enum(['ACTIVE', 'REVOKED', 'EXPIRED']),
  activeTenantId: z.uuid().nullable(),
  userAgentSummary: z.string().nullable(),
  createdAt: z.string(),
  lastUsedAt: z.string(),
  expiresAt: z.string(),
  isCurrent: z.boolean(),
});

export type AuthSessionSummary = z.infer<typeof AuthSessionSummarySchema>;

export const AuthStatePayloadSchema = z.object({
  user: AuthUserProfileSchema,
  activeTenantId: z.uuid().nullable(),
  activePermissions: z.array(z.string()),
  memberships: z.array(AuthMembershipSummarySchema),
  session: AuthSessionSummarySchema,
});

export type AuthStatePayload = z.infer<typeof AuthStatePayloadSchema>;

export const RegisterResponsePayloadSchema = z.object({
  user: AuthUserProfileSchema,
  emailVerificationRequired: z.boolean(),
  verificationDeliveryMode: z.enum(['provider', 'development_sink', 'unconfigured']),
  message: z.string(),
});

export type RegisterResponsePayload = z.infer<typeof RegisterResponsePayloadSchema>;

export const AuthMessagePayloadSchema = z.object({
  message: z.string(),
});

export type AuthMessagePayload = z.infer<typeof AuthMessagePayloadSchema>;

export const AuthStateApiResponseSchema = createApiSuccessSchema(AuthStatePayloadSchema);
export const AuthSessionsListApiResponseSchema = createApiSuccessSchema(
  z.array(AuthSessionSummarySchema),
);
export const RegisterApiResponseSchema = createApiSuccessSchema(RegisterResponsePayloadSchema);
export const AuthMessageApiResponseSchema = createApiSuccessSchema(AuthMessagePayloadSchema);

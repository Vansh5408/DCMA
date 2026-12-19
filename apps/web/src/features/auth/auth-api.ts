import {
  AuthMessageApiResponseSchema,
  type AuthMessagePayload,
  type AuthSessionSummary,
  AuthSessionsListApiResponseSchema,
  AuthStateApiResponseSchema,
  type AuthStatePayload,
  type ChangePasswordRequest,
  type ConfirmEmailVerificationInput,
  type ForgotPasswordRequest,
  type LoginRequest,
  RegisterApiResponseSchema,
  type RegisterRequest,
  type RegisterResponsePayload,
  type RequestEmailVerificationInput,
  type ResetPasswordRequest,
  type SwitchTenantRequest,
} from '@dcam/contracts';
import { apiRequest } from '@/lib/api-client';

export const authKeys = {
  all: ['auth'] as const,
  me: () => ['auth', 'me'] as const,
  sessions: (userId: string | null) => ['auth', 'sessions', userId] as const,
};

export function fetchAuthMe(signal?: AbortSignal): Promise<AuthStatePayload> {
  return apiRequest<AuthStatePayload>('/api/v1/auth/me', {
    method: 'GET',
    responseSchema: AuthStateApiResponseSchema,
    signal,
  });
}

export function loginUser(input: LoginRequest): Promise<AuthStatePayload> {
  return apiRequest<AuthStatePayload>('/api/v1/auth/login', {
    method: 'POST',
    body: input,
    responseSchema: AuthStateApiResponseSchema,
    skipAutoRefresh: true,
  });
}

export function registerUser(input: RegisterRequest): Promise<RegisterResponsePayload> {
  return apiRequest<RegisterResponsePayload>('/api/v1/auth/register', {
    method: 'POST',
    body: input,
    responseSchema: RegisterApiResponseSchema,
    skipAutoRefresh: true,
  });
}

export function switchTenant(input: SwitchTenantRequest): Promise<AuthStatePayload> {
  return apiRequest<AuthStatePayload>('/api/v1/auth/tenant/switch', {
    method: 'POST',
    body: input,
    responseSchema: AuthStateApiResponseSchema,
  });
}

export function changePassword(input: ChangePasswordRequest): Promise<AuthMessagePayload> {
  return apiRequest<AuthMessagePayload>('/api/v1/auth/password/change', {
    method: 'POST',
    body: input,
    responseSchema: AuthMessageApiResponseSchema,
  });
}

export function forgotPassword(input: ForgotPasswordRequest): Promise<AuthMessagePayload> {
  return apiRequest<AuthMessagePayload>('/api/v1/auth/password/forgot', {
    method: 'POST',
    body: input,
    responseSchema: AuthMessageApiResponseSchema,
    skipAutoRefresh: true,
  });
}

export function resetPassword(input: ResetPasswordRequest): Promise<AuthMessagePayload> {
  return apiRequest<AuthMessagePayload>('/api/v1/auth/password/reset', {
    method: 'POST',
    body: input,
    responseSchema: AuthMessageApiResponseSchema,
    skipAutoRefresh: true,
  });
}

export function requestEmailVerification(
  input: RequestEmailVerificationInput,
): Promise<AuthMessagePayload> {
  return apiRequest<AuthMessagePayload>('/api/v1/auth/verify-email/request', {
    method: 'POST',
    body: input,
    responseSchema: AuthMessageApiResponseSchema,
    skipAutoRefresh: true,
  });
}

export function confirmEmailVerification(
  input: ConfirmEmailVerificationInput,
): Promise<AuthMessagePayload> {
  return apiRequest<AuthMessagePayload>('/api/v1/auth/verify-email/confirm', {
    method: 'POST',
    body: input,
    responseSchema: AuthMessageApiResponseSchema,
    skipAutoRefresh: true,
  });
}

export function fetchActiveSessions(signal?: AbortSignal): Promise<AuthSessionSummary[]> {
  return apiRequest<AuthSessionSummary[]>('/api/v1/auth/sessions', {
    method: 'GET',
    responseSchema: AuthSessionsListApiResponseSchema,
    signal,
  });
}

export function revokeSessionById(sessionId: string): Promise<AuthMessagePayload> {
  return apiRequest<AuthMessagePayload>(`/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    responseSchema: AuthMessageApiResponseSchema,
  });
}

export function logoutCurrent(): Promise<AuthMessagePayload> {
  return apiRequest<AuthMessagePayload>('/api/v1/auth/logout', {
    method: 'POST',
    responseSchema: AuthMessageApiResponseSchema,
    skipAutoRefresh: true,
  });
}

export function logoutAllDevices(): Promise<AuthMessagePayload> {
  return apiRequest<AuthMessagePayload>('/api/v1/auth/logout-all', {
    method: 'POST',
    responseSchema: AuthMessageApiResponseSchema,
    skipAutoRefresh: true,
  });
}

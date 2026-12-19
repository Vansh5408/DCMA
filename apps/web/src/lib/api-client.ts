import {
  ApiErrorResponseSchema,
  type HealthApiResponse,
  HealthApiResponseSchema,
} from '@dcam/contracts';
import type { ZodType } from 'zod';
import { webEnv } from '@/config/env';

export type ApiProbeResult =
  | {
      reachable: true;
      health: HealthApiResponse['data'];
      requestId: string;
    }
  | {
      reachable: false;
      reason: string;
    };

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;
  readonly details?: ReadonlyArray<{ field?: string; reason: string }>;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    requestId?: string;
    details?: ReadonlyArray<{ field?: string; reason: string }>;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId ?? 'unknown';
    this.details = params.details;
  }
}

const CSRF_COOKIE_NAME = 'dcam_csrf_token';
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const encodedPrefix = `${name}=`;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(encodedPrefix)) {
      return decodeURIComponent(trimmed.slice(encodedPrefix.length));
    }
  }
  return null;
}

let inFlightRefresh: Promise<boolean> | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function registerSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

async function attemptSilentRefresh(): Promise<boolean> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    const csrfToken = readCookie(CSRF_COOKIE_NAME);
    const endpoint = `${webEnv.NEXT_PUBLIC_API_URL.replace(/\/$/, '')}/api/v1/auth/refresh`;
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        },
        cache: 'no-store',
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export interface ApiRequestOptions<TOutput> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  responseSchema?: ZodType<{ data: TOutput }>;
  signal?: AbortSignal;
  skipAutoRefresh?: boolean;
}

/**
 * Executes cookie-authenticated requests against DCAM API with automatic CSRF double-submit header
 * propagation and single-flight silent refresh on 401 session expiration.
 */
export async function apiRequest<TOutput>(
  path: string,
  options: ApiRequestOptions<TOutput> = {},
): Promise<TOutput> {
  const method = (options.method ?? 'GET').toUpperCase() as
    'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  const baseUrl = webEnv.NEXT_PUBLIC_API_URL.replace(/\/$/, '');
  const endpoint = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (STATE_CHANGING_METHODS.has(method)) {
    const csrfToken = readCookie(CSRF_COOKIE_NAME);
    if (csrfToken) {
      headers['X-CSRF-Token'] = csrfToken;
    }
  }

  const response = await fetch(endpoint, {
    method,
    credentials: 'include',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
    signal: options.signal,
  });

  if (
    response.status === 401 &&
    !options.skipAutoRefresh &&
    !path.startsWith('/api/v1/auth/login') &&
    !path.startsWith('/api/v1/auth/refresh') &&
    !path.startsWith('/api/v1/auth/register')
  ) {
    const refreshed = await attemptSilentRefresh();
    if (refreshed) {
      return apiRequest<TOutput>(path, { ...options, skipAutoRefresh: true });
    }
    sessionExpiredHandler?.();
  }

  const json: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const parsedError = ApiErrorResponseSchema.safeParse(json);
    if (parsedError.success) {
      throw new ApiClientError({
        status: parsedError.data.error.status,
        code: parsedError.data.error.code,
        message: parsedError.data.error.message,
        requestId: parsedError.data.error.requestId,
        details: parsedError.data.error.details,
      });
    }
    throw new ApiClientError({
      status: response.status,
      code: 'HTTP_ERROR',
      message: `API request failed with HTTP ${response.status}.`,
    });
  }

  if (options.responseSchema) {
    const parsed = options.responseSchema.safeParse(json);
    if (!parsed.success) {
      throw new ApiClientError({
        status: 500,
        code: 'CONTRACT_MISMATCH',
        message: 'Server response did not match the expected API contract.',
      });
    }
    return parsed.data.data;
  }

  const envelope = json as { data?: TOutput } | null;
  if (!envelope || !('data' in envelope)) {
    throw new ApiClientError({
      status: 500,
      code: 'INVALID_RESPONSE',
      message: 'Malformed API response envelope.',
    });
  }
  return envelope.data as TOutput;
}

export async function fetchApiHealth(signal?: AbortSignal): Promise<ApiProbeResult> {
  const endpoint = `${webEnv.NEXT_PUBLIC_API_URL.replace(/\/$/, '')}/api/v1/health`;

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal,
    });

    const json: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      const errorParsed = ApiErrorResponseSchema.safeParse(json);
      return {
        reachable: false,
        reason: errorParsed.success
          ? `${errorParsed.data.error.code}: ${errorParsed.data.error.message}`
          : `API returned HTTP ${response.status}`,
      };
    }

    const parsed = HealthApiResponseSchema.safeParse(json);
    if (!parsed.success) {
      return {
        reachable: false,
        reason: 'API health response did not match shared contract schema.',
      };
    }

    return {
      reachable: true,
      health: parsed.data.data,
      requestId: parsed.data.meta.requestId,
    };
  } catch (err) {
    return {
      reachable: false,
      reason: err instanceof Error ? err.message : 'Network error reaching backend API.',
    };
  }
}

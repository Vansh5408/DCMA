import {
  ApiErrorResponseSchema,
  type HealthApiResponse,
  HealthApiResponseSchema,
} from '@dcam/contracts';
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

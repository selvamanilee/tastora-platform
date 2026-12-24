import { apiErrorSchema, cuisineListSchema, platformStatusSchema } from '@tastora/schemas';
import type { Cuisine, PlatformStatus } from '@tastora/types';
import type { z } from 'zod';

const TIMEOUT_MS = 10_000;

export class ApiError extends Error {
  constructor(
    /** An API error code, or `UNREACHABLE` / `BAD_RESPONSE` when no usable answer arrived. */
    readonly code: string,
    message: string,
    readonly status?: number,
    readonly details: string[] = [],
    readonly requestId?: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'ApiError';
  }
}

export interface ApiClient {
  getStatus(signal?: AbortSignal): Promise<PlatformStatus>;
  listCuisines(signal?: AbortSignal): Promise<Cuisine[]>;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function createApiClient(baseUrl: string): ApiClient {
  async function get<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    let response: Response;
    let text: string;
    try {
      response = await fetch(new URL(`/api/v1${path}`, baseUrl), {
        headers: { accept: 'application/json' },
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      text = await response.text();
    } catch (cause) {
      if (signal?.aborted) throw cause;
      throw new ApiError(
        'UNREACHABLE',
        'We can’t reach Tastora. Check your connection and try again.',
        undefined,
        [],
        undefined,
        { cause },
      );
    }

    const body = parseJson(text);
    if (!response.ok) {
      const parsed = apiErrorSchema.safeParse(body);
      if (parsed.success) {
        const { code, message, details, requestId } = parsed.data.error;
        throw new ApiError(code, message, response.status, details, requestId);
      }
    } else {
      const parsed = schema.safeParse(body);
      if (parsed.success) return parsed.data;
    }
    throw new ApiError(
      'BAD_RESPONSE',
      'Tastora sent an answer this page can’t read. Reload to try again.',
      response.status,
    );
  }

  return {
    getStatus: (signal) => get('/health/status', platformStatusSchema, signal),
    listCuisines: (signal) => get('/cuisines', cuisineListSchema, signal),
  };
}

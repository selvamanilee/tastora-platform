import {
  apiErrorSchema,
  authResultSchema,
  cuisineListSchema,
  currentUserSchema,
  type LoginInput,
  otpSentSchema,
  platformStatusSchema,
  type RegisterInput,
  type SendOtpInput,
  sessionListSchema,
  type SetRolesInput,
  type UpdateProfileInput,
  type UserListQuery,
  userPageSchema,
  userSummarySchema,
  type VerifyOtpInput,
} from '@tastora/schemas';
import { APP_HEADER, type AppName, type AuthResult, type CurrentUser } from '@tastora/types';
import { z } from 'zod';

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

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  schema: z.ZodType<T>;
  signal?: AbortSignal;
}

const nothing = z.undefined();

export type ApiClient = ReturnType<typeof createApiClient>;

/**
 * Talks to the API on behalf of one app. The access token lives only in this closure; the refresh
 * token is a cookie that scripts cannot read.
 */
export function createApiClient(baseUrl: string, app: AppName) {
  let accessToken: string | undefined;
  let refreshing: Promise<CurrentUser> | undefined;
  let onSessionEnded = () => {};

  async function send<T>(path: string, options: RequestOptions<T>): Promise<T> {
    const { method = 'GET', body, schema, signal } = options;
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    let response: Response;
    let text: string;
    try {
      response = await fetch(new URL(`/api/v1${path}`, baseUrl), {
        method,
        // Sends and stores the refresh cookie, which lives on the API's own host.
        credentials: 'include',
        headers: {
          accept: 'application/json',
          [APP_HEADER]: app,
          ...(body !== undefined && { 'content-type': 'application/json' }),
          ...(accessToken && { authorization: `Bearer ${accessToken}` }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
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

    const json = parseJson(text);
    if (!response.ok) {
      const parsed = apiErrorSchema.safeParse(json);
      if (parsed.success) {
        const { code, message, details, requestId } = parsed.data.error;
        throw new ApiError(code, message, response.status, details, requestId);
      }
    } else {
      const parsed = schema.safeParse(json);
      if (parsed.success) return parsed.data;
    }
    throw new ApiError(
      'BAD_RESPONSE',
      'Tastora sent an answer this page can’t read. Reload to try again.',
      response.status,
    );
  }

  /** Like `send`, but renews an expired access token once and tries again. */
  async function sendAsUser<T>(path: string, options: RequestOptions<T>): Promise<T> {
    try {
      return await send(path, options);
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'UNAUTHENTICATED') throw error;
    }
    await restoreSession();
    return send(path, options);
  }

  const keep = ({ accessToken: token, user }: AuthResult): CurrentUser => {
    accessToken = token;
    return user;
  };

  /**
   * Gets a new access token from the refresh cookie. Callers share one request, because each
   * refresh token works once.
   */
  function restoreSession(): Promise<CurrentUser> {
    refreshing ??= send('/auth/refresh', { method: 'POST', schema: authResultSchema })
      .then(keep)
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) {
          accessToken = undefined;
          onSessionEnded();
        }
        throw error;
      })
      .finally(() => {
        refreshing = undefined;
      });
    return refreshing;
  }

  const signInWith = async (path: string, body: unknown) =>
    keep(await send(path, { method: 'POST', body, schema: authResultSchema }));

  return {
    getStatus: (signal?: AbortSignal) =>
      send('/health/status', { schema: platformStatusSchema, signal }),
    listCuisines: (signal?: AbortSignal) =>
      send('/cuisines', { schema: cuisineListSchema, signal }),

    register: (input: RegisterInput) => signInWith('/auth/register', input),
    login: (input: LoginInput) => signInWith('/auth/login', input),
    verifyOtp: (input: VerifyOtpInput) => signInWith('/auth/verify-otp', input),
    sendOtp: (input: SendOtpInput) =>
      send('/auth/send-otp', { method: 'POST', body: input, schema: otpSentSchema }),
    restoreSession,
    logout: async () => {
      await send('/auth/logout', { method: 'POST', schema: nothing });
      accessToken = undefined;
    },
    /** Called when the server says the session is over. */
    setSessionEndedHandler: (handler: () => void) => {
      onSessionEnded = handler;
    },

    updateProfile: (input: UpdateProfileInput) =>
      sendAsUser('/auth/me', { method: 'PATCH', body: input, schema: currentUserSchema }),
    linkPhone: (input: VerifyOtpInput) =>
      sendAsUser('/auth/me/phone', { method: 'PUT', body: input, schema: currentUserSchema }),
    listSessions: (signal?: AbortSignal) =>
      sendAsUser('/auth/sessions', { schema: sessionListSchema, signal }),
    endSession: (id: string) =>
      sendAsUser(`/auth/sessions/${id}`, { method: 'DELETE', schema: nothing }),

    listUsers: ({ search, page, pageSize }: UserListQuery, signal?: AbortSignal) =>
      sendAsUser(
        `/admin/users?${new URLSearchParams({ search, page: `${page}`, pageSize: `${pageSize}` })}`,
        { schema: userPageSchema, signal },
      ),
    setUserRoles: (id: string, input: SetRolesInput) =>
      sendAsUser(`/admin/users/${id}/roles`, {
        method: 'PUT',
        body: input,
        schema: userSummarySchema,
      }),
  };
}

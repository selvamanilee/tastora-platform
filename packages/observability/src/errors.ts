import * as Sentry from '@sentry/node';
import { hidePersonalData } from '@tastora/schemas';

/**
 * Sends unexpected errors, and a share of traces, to Sentry or anything that speaks its protocol.
 * Off without `SENTRY_DSN`. Call it before anything else is imported, so that traces see databases
 * and other servers. Personal data is taken out before a report leaves.
 */
export function startErrorTracking(service: 'api' | 'worker', env = process.env): boolean {
  if (!env.SENTRY_DSN) return false;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV ?? 'development',
    release: env.RELEASE || undefined,
    initialScope: { tags: { service } },
    tracesSampleRate: Number(env.SENTRY_TRACES_SAMPLE_RATE || 0),
    // Whole traces, because the newer way of sending them skips `beforeSendTransaction`.
    traceLifecycle: 'static',
    // What happened before an error holds addresses of pages and messages. The log has it.
    maxBreadcrumbs: 0,
    beforeSend: ({ request: _request, user: _user, ...event }) => hidePersonalData(event),
    beforeSendTransaction: ({ request: _request, user: _user, ...event }) =>
      hidePersonalData(event),
  });
  return true;
}

/** Reports an error that nobody expected. The details must not say who was affected. */
export function reportError(error: unknown, details: Record<string, string | undefined> = {}) {
  Sentry.captureException(error, { extra: details });
}

/** Call before the process ends, or the last reports are lost. */
export const flushErrors = (): Promise<boolean> => Sentry.close(2_000);

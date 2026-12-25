import { hidePersonalData } from '@tastora/schemas';

const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;
type Sentry = typeof import('@sentry/browser');
let sentry: Promise<Sentry> | undefined;

/** Loaded only where error reports are set up, and after the page, so nobody waits for it. */
export function startErrorReports(app: string): void {
  if (!DSN || sentry) return;
  // What goes wrong before it has loaded.
  const early: unknown[] = [];
  const keep = (event: ErrorEvent | PromiseRejectionEvent) =>
    early.push('reason' in event ? event.reason : event.error);
  window.addEventListener('error', keep);
  window.addEventListener('unhandledrejection', keep);
  sentry = import('@sentry/browser').then((loaded) => {
    window.removeEventListener('error', keep);
    window.removeEventListener('unhandledrejection', keep);
    loaded.init({
      dsn: DSN,
      environment: process.env.NODE_ENV,
      release: process.env.NEXT_PUBLIC_RELEASE || undefined,
      initialScope: { tags: { service: app } },
      maxBreadcrumbs: 0,
      // Or the tracker notes the visitor's IP address.
      dataCollection: { userInfo: false },
      // Counts visits, which nobody asked for.
      integrations: (all) => all.filter(({ name }) => name !== 'BrowserSession'),
      // The address of the page is enough. Without its query, which can hold a position.
      beforeSend: ({ request, user: _user, ...event }) => ({
        ...hidePersonalData(event),
        request: request?.url ? { url: request.url.replace(/[?#].*/, '') } : undefined,
      }),
    });
    early.forEach((error) => loaded.captureException(error));
    return loaded;
  });
  // Blocked or offline. The page works without it.
  sentry.catch(() => undefined);
}

export function reportPageError(error: unknown): void {
  void sentry?.then((loaded) => loaded.captureException(error)).catch(() => undefined);
}

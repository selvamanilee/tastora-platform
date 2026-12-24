/** Where to go after signing in: the `next` parameter, if it is a page of this app. */
export function nextPath(fallback = '/'): string {
  const next = new URLSearchParams(window.location.search).get('next');
  if (!next) return fallback;
  // Resolving it catches disguised links to other sites, such as `//evil.example` and `/\evil`.
  const url = URL.parse(next, window.location.origin);
  return url?.origin === window.location.origin ? url.pathname + url.search : fallback;
}

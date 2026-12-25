import { Histogram, metrics } from '@tastora/observability';
import type { NextFunction, Request, Response } from 'express';

const duration = new Histogram({
  name: 'tastora_http_request_duration_seconds',
  help: 'How long the API took to answer',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [metrics],
});

/** Measures every request by its route, such as `/api/v1/orders/:id`, never by the address itself. */
export function measureRequests(request: Request, response: Response, next: NextFunction): void {
  const stop = duration.startTimer({ method: request.method });
  response.on('finish', () => {
    const route = (request.route as { path?: string } | undefined)?.path ?? 'none';
    stop({ route, status: response.statusCode });
  });
  next();
}

import { createServer, type Server } from 'node:http';
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from 'prom-client';

export { Counter, Gauge, Histogram };

/** Everything this process measures. */
export const metrics = new Registry();
let hasDefaults = false;

/**
 * Serves the measurements to Prometheus on a port of their own, which the proxy never opens to the
 * internet. Off without a port.
 */
export async function startMetricsServer(port: number | undefined): Promise<Server | undefined> {
  if (port === undefined) return undefined;
  if (!hasDefaults) collectDefaultMetrics({ register: metrics });
  hasDefaults = true;
  const server = createServer((request, response) => {
    if (request.url !== '/metrics') {
      response.writeHead(404).end();
      return;
    }
    metrics.metrics().then(
      (text) => response.writeHead(200, { 'content-type': metrics.contentType }).end(text),
      () => response.writeHead(500).end(),
    );
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject).listen(port, '0.0.0.0', resolve);
  });
  return server;
}

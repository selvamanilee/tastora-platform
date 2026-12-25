import { startSpan } from '@sentry/node';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { flushErrors, reportError, startErrorTracking } from './errors';
import { Counter, metrics, startMetricsServer } from './metrics';

it('serves measurements, and nothing else', async () => {
  await expect(startMetricsServer(undefined)).resolves.toBeUndefined();
  new Counter({ name: 'plates_total', help: 'Plates', registers: [metrics] }).inc(3);
  const server = (await startMetricsServer(0))!;
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const text = await (await fetch(`${url}/metrics`)).text();
  expect(text).toContain('plates_total 3');
  expect(text).toContain('process_start_time_seconds');
  expect((await fetch(`${url}/anything`)).status).toBe(404);
  server.close();
});

it('reports errors and traces without personal data', async () => {
  const received: string[] = [];
  const sentry = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on('data', (part: Buffer) => parts.push(part));
    request.on('end', () => {
      received.push(Buffer.concat(parts).toString());
      response.writeHead(200, { 'content-type': 'application/json' }).end('{}');
    });
  });
  await new Promise<void>((resolve) => sentry.listen(0, '127.0.0.1', resolve));
  const { port } = sentry.address() as AddressInfo;

  expect(startErrorTracking('api', {})).toBe(false);
  expect(
    startErrorTracking('api', {
      SENTRY_DSN: `http://key@127.0.0.1:${port}/1`,
      RELEASE: 'abc123',
      NODE_ENV: 'production',
      SENTRY_TRACES_SAMPLE_RATE: '1',
    }),
  ).toBe(true);
  reportError(new Error('No plate for asha@example.com, +919876543210'), { requestId: 'r-1' });
  startSpan({ name: 'GET /restaurants?latitude=12.9719' }, () =>
    startSpan({ name: 'dish', attributes: { 'url.query': 'longitude=77.6412' } }, () => undefined),
  );
  await flushErrors();
  sentry.close();

  const report = received.join('\n');
  expect(report).toContain('No plate for [email], [phone]');
  expect(report).toContain('"requestId":"r-1"');
  expect(report).toContain('"release":"abc123"');
  expect(report).toContain('"service":"api"');
  expect(report).toContain('GET /restaurants?latitude=[hidden]');
  expect(report).toContain('longitude=[hidden]');
  expect(report).not.toMatch(/asha|98765|12\.97|77\.64/);
});

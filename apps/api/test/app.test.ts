import type { AddressInfo } from 'node:net';
import { Controller, Get, Module } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { apiErrorSchema, cuisineListSchema, platformStatusSchema } from '@tastora/schemas';
import { WORKER_HEARTBEAT_KEY } from '@tastora/types';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { RedisService } from '../src/cache/redis.service';
import { Public } from '../src/auth/access.decorators';
import { PrismaService } from '../src/database/prisma.service';
import { startApp, type TestApp } from './support';

const METRICS_PORT = 9465;
const ALLOWED_ORIGIN = 'http://localhost:3000';

@Public()
@Controller('test-only')
class FailingController {
  @Get('crash')
  crash(): never {
    throw new Error('connection string postgresql://secret');
  }
}

@Module({ controllers: [FailingController] })
class FailingModule {}

describe('API', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  let port: number;
  let close: TestApp['close'];
  let reset: TestApp['reset'];

  beforeAll(async () => {
    Object.assign(process.env, { METRICS_PORT, RELEASE: 'test-build' });
    ({ app, close, reset } = await startApp([FailingModule]));
    port = (app.getHttpServer().address() as AddressInfo).port;
    prisma = app.get(PrismaService);
    redis = app.get(RedisService);
  });

  beforeEach(async () => {
    await reset();
  });

  afterAll(() => close());

  const http = () => request(app.getHttpServer());

  describe('health', () => {
    it('reports liveness', async () => {
      await http().get('/api/v1/health').expect(200, { status: 'ok', release: 'test-build' });
    });

    it('is ready with PostgreSQL and Redis even when no worker is running', async () => {
      const { body } = await http().get('/api/v1/health/ready').expect(200);
      expect(platformStatusSchema.parse(body)).toMatchObject({
        status: 'degraded',
        services: { database: 'up', cache: 'up', worker: 'down' },
      });
    });

    it('sees the worker once it has sent a heartbeat', async () => {
      await redis.set(WORKER_HEARTBEAT_KEY, 'now', 'PX', 5_000);
      const { body } = await http().get('/api/v1/health/status').expect(200);
      expect(platformStatusSchema.parse(body).status).toBe('ok');
    });

    it('measures requests by route, services and what waits, on a port of its own', async () => {
      await http().get('/api/v1/restaurants/some-place?latitude=12.9&longitude=77.6').expect(404);
      await http().get('/api/v1/metrics').expect(404);
      const response = await fetch(`http://127.0.0.1:${METRICS_PORT}/metrics`);
      const text = await response.text();
      expect(text).toContain('route="/api/v1/restaurants/:id",status="404"} 1');
      expect(text).not.toContain('some-place');
      expect(text).toContain('tastora_service_up{service="database"} 1');
      expect(text).toContain('tastora_service_up{service="worker"} 0');
      for (const name of ['messages_waiting_seconds', 'orders_waiting_seconds', 'refunds_failed']) {
        expect(text).toContain(`tastora_${name} 0`);
      }
    });
  });

  describe('cuisines', () => {
    it('returns active cuisines in display order, without internal fields', async () => {
      await prisma.cuisine.createMany({
        data: [
          { name: 'Chaat', slug: 'chaat', sortOrder: 2 },
          { name: 'Biryani', slug: 'biryani', sortOrder: 1 },
          { name: 'Retired', slug: 'retired', sortOrder: 0, isActive: false },
        ],
      });
      const { body } = await http().get('/api/v1/cuisines').expect(200);
      expect(cuisineListSchema.parse(body).map((c) => c.slug)).toEqual(['biryani', 'chaat']);
      expect(Object.keys(body[0]).sort()).toEqual(['id', 'name', 'slug']);
    });
  });

  describe('errors', () => {
    it('uses the shared error body and returns the request id', async () => {
      const response = await http().get('/api/v1/nope').set('x-request-id', 'test-request-1');
      expect(response.status).toBe(404);
      expect(response.headers['x-request-id']).toBe('test-request-1');
      expect(apiErrorSchema.parse(response.body).error).toMatchObject({
        code: 'NOT_FOUND',
        requestId: 'test-request-1',
      });
    });

    it('gives an id to a request outside the API too', async () => {
      const { body } = await http().get('/nope').expect(404);
      expect(body.error.requestId).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('replaces an unsafe request id', async () => {
      const response = await http().get('/api/v1/health').set('x-request-id', 'a b"c<script>');
      expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('does not leak the cause of an unexpected failure', async () => {
      const response = await http().get('/api/v1/test-only/crash').expect(500);
      expect(apiErrorSchema.parse(response.body).error.code).toBe('INTERNAL_SERVER_ERROR');
      expect(response.text).not.toContain('secret');
    });

    it('answers malformed JSON with 400', async () => {
      const response = await http()
        .post('/api/v1/cuisines')
        .set('content-type', 'application/json')
        .send('{"broken');
      expect(response.status).toBe(400);
      expect(apiErrorSchema.parse(response.body).error.code).toBe('BAD_REQUEST');
    });
  });

  describe('browser access', () => {
    it('allows a configured origin and no other', async () => {
      const allowed = await http().get('/api/v1/health').set('origin', ALLOWED_ORIGIN);
      expect(allowed.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
      const other = await http().get('/api/v1/health').set('origin', 'https://evil.example');
      expect(other.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('Socket.IO', () => {
    let socket: Socket | undefined;
    afterEach(() => socket?.close());

    const connect = (origin: string) =>
      new Promise<unknown>((resolve, reject) => {
        socket = io(`http://localhost:${port}`, {
          transports: ['websocket'],
          reconnection: false,
          extraHeaders: { origin },
        });
        socket.on('system.ready', resolve);
        socket.on('connect_error', reject);
      });

    it('greets a client from an allowed origin', async () => {
      await expect(connect(ALLOWED_ORIGIN)).resolves.toEqual({ serverTime: expect.any(String) });
    });

    it('refuses a WebSocket from any other origin', async () => {
      await expect(connect('https://evil.example')).rejects.toThrow();
    });
  });

  it('publishes OpenAPI documentation', async () => {
    const { body } = await http().get('/api/docs-json').expect(200);
    expect(Object.keys(body.paths)).toEqual(
      expect.arrayContaining(['/api/v1/health', '/api/v1/cuisines']),
    );
  });
});

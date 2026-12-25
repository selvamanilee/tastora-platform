import { type INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Redis } from 'ioredis';
import type { Server, ServerOptions } from 'socket.io';

/**
 * Applies the REST API's origin allowlist to Socket.IO, and connects the API's processes through
 * Redis: what one of them sends reaches browsers that are connected to another.
 */
export class SocketIoAdapter extends IoAdapter {
  protected override readonly logger = new Logger(SocketIoAdapter.name);
  private readonly connections: Redis[];

  constructor(
    app: INestApplicationContext,
    private readonly origins: string[],
    /** Null for a single process. */
    redis: Redis | null,
  ) {
    super(app);
    this.connections = redis
      ? [redis.duplicate(), redis.duplicate({ maxRetriesPerRequest: null })]
      : [];
    for (const connection of this.connections) {
      connection.on('error', (error) => this.logger.error(`Redis: ${error.message}`));
    }
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const server: Server = super.createIOServer(port, {
      ...options,
      cors: { origin: this.origins, credentials: true },
      // CORS does not cover WebSocket upgrades, so check the origin on every request.
      // Non-browser clients send no Origin header and are allowed.
      allowRequest: (request, callback) => {
        const { origin } = request.headers;
        callback(null, origin === undefined || this.origins.includes(origin));
      },
      // Messages from browsers are a token and an id.
      maxHttpBufferSize: 10_000,
    } as ServerOptions);
    const [publisher, subscriber] = this.connections;
    if (!publisher || !subscriber) return server;
    // Channels, unlike keys, are shared between the numbered databases of a Redis server.
    const key = `tastora:live:${publisher.options.db ?? 0}`;
    server.adapter(createAdapter(this.forgiving(publisher), subscriber, { key }));
    return server;
  }

  override async dispose(): Promise<void> {
    this.connections.forEach((connection) => connection.disconnect());
  }

  /** The adapter does not wait for its messages, so one that fails would end the process. */
  private forgiving(publisher: Redis): Redis {
    const publish = publisher.publish.bind(publisher);
    publisher.publish = async (channel, message) => {
      try {
        return await publish(channel, message);
      } catch (error) {
        this.logger.warn(`An event stayed on this server: ${error}`);
        return 0;
      }
    };
    return publisher;
  }
}

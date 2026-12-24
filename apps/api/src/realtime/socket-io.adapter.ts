import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';

/** Applies the REST API's origin allowlist to Socket.IO. */
export class SocketIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly origins: string[],
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: this.origins, credentials: true },
      // CORS does not cover WebSocket upgrades, so check the origin on every request.
      // Non-browser clients send no Origin header and are allowed.
      allowRequest: (request, callback) => {
        const { origin } = request.headers;
        callback(null, origin === undefined || this.origins.includes(origin));
      },
    } as ServerOptions);
  }
}

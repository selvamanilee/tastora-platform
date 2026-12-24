import {
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { trackOrderSchema } from '@tastora/schemas';
import {
  type ClientToServerEvents,
  type RiderLocation,
  type ServerToClientEvents,
  TRACKING_LASTS_MS,
} from '@tastora/types';
import type { Server, Socket } from 'socket.io';
import { SessionsService } from '../auth/sessions.service';
import { PrismaService } from '../database/prisma.service';

interface SocketData {
  /** When to stop following each order. */
  tracked: Map<string, NodeJS.Timeout>;
  requests: number;
}
type NoEvents = Record<string, never>;
type Client = Socket<ClientToServerEvents, ServerToClientEvents, NoEvents, SocketData>;

const roomOf = (orderId: string) => `order:${orderId}`;
/** A page asks once for each order it shows, and again every few minutes. */
const REQUESTS_ALLOWED = 100;

/**
 * Anyone may connect, and hears only `system.ready`. Following an order takes the access token of
 * its customer. It ends after a few minutes unless the page asks again, so a session that was ended
 * stops hearing too.
 */
@WebSocketGateway()
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  private readonly server!: Server<ClientToServerEvents, ServerToClientEvents>;

  constructor(
    private readonly sessions: SessionsService,
    private readonly prisma: PrismaService,
  ) {}

  handleConnection(client: Client): void {
    client.data = { tracked: new Map(), requests: 0 };
    client.emit('system.ready', { serverTime: new Date().toISOString() });
  }

  handleDisconnect(client: Client): void {
    client.data.tracked.forEach((timer) => clearTimeout(timer));
  }

  @SubscribeMessage('order.track')
  async track(client: Client, body: unknown): Promise<{ ok: boolean }> {
    if (++client.data.requests > REQUESTS_ALLOWED) return { ok: false };
    const request = trackOrderSchema.safeParse(body);
    if (!request.success) return { ok: false };
    const { orderId, accessToken } = request.data;
    const principal = await this.sessions.authenticate(accessToken);
    if (!principal) return { ok: false };
    const where = { id: orderId, customerId: principal.user.id };
    if (!(await this.prisma.order.count({ where }))) return { ok: false };
    // Gone while we looked. A timer would outlive it.
    if (!client.connected) return { ok: false };

    const { tracked } = client.data;
    clearTimeout(tracked.get(orderId));
    tracked.set(
      orderId,
      setTimeout(() => {
        tracked.delete(orderId);
        void client.leave(roomOf(orderId));
      }, TRACKING_LASTS_MS).unref(),
    );
    await client.join(roomOf(orderId));
    return { ok: true };
  }

  sendLocation(orderId: string, location: RiderLocation): void {
    this.server.to(roomOf(orderId)).emit('delivery.location', { orderId, location });
  }

  /** Once an order is handed over, where its partner goes next is nobody's business. */
  stopTracking(orderId: string): void {
    this.server.in(roomOf(orderId)).socketsLeave(roomOf(orderId));
  }
}

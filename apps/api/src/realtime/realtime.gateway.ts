import {
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Inject } from '@nestjs/common';
import { IN_MEMORY } from '@tastora/config';
import { startLiveSchema, trackOrderSchema } from '@tastora/schemas';
import {
  type ClientToServerEvents,
  LISTENING_LASTS_MS,
  type LiveEvent,
  type LiveEventName,
  type RiderLocation,
  type ServerToClientEvents,
} from '@tastora/types';
import type { Server, Socket } from 'socket.io';
import { SessionsService } from '../auth/sessions.service';
import { ENV, type Env } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';
import type { Listener } from '../live/live-events.service';
import { audienceOf } from '../notifications/audience';

interface SocketData {
  /** When to leave each room. */
  rooms: Map<string, NodeJS.Timeout>;
  /** The room of the person who is signed in. */
  own?: string;
  requests: number;
}
type NoEvents = Record<string, never>;
type Client = Socket<ClientToServerEvents, ServerToClientEvents, NoEvents, SocketData>;

const orderRoom = (orderId: string) => `order:${orderId}`;
const ownRoom = ({ userId, audience }: Listener) => `person:${userId}:${audience}`;
/** A page asks once for itself and for each order it follows, and again every few minutes. */
const REQUESTS_ALLOWED = 1000;

const NO = { ok: false };
const YES = { ok: true };

/**
 * Anyone may connect, and hears only `system.ready`. Hearing more takes an access token, and the
 * server decides from it what that is: nobody can ask for someone else's events. It ends after a
 * few minutes unless the page asks again, so a session that was ended stops hearing too.
 */
@WebSocketGateway()
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  private readonly server!: Server<ClientToServerEvents, ServerToClientEvents>;

  /** Without Redis, news could reach another process than the page did. Pages then keep asking instead. */
  private readonly isLive: boolean;

  constructor(
    @Inject(ENV) env: Env,
    private readonly sessions: SessionsService,
    private readonly prisma: PrismaService,
  ) {
    this.isLive = env.REDIS_URL !== IN_MEMORY;
  }

  handleConnection(client: Client): void {
    client.data = { rooms: new Map(), requests: 0 };
    client.emit('system.ready', { serverTime: new Date().toISOString() });
  }

  handleDisconnect(client: Client): void {
    client.data.rooms.forEach((timer) => clearTimeout(timer));
  }

  @SubscribeMessage('live.start')
  async start(client: Client, body: unknown): Promise<{ ok: boolean }> {
    if (!this.isLive || ++client.data.requests > REQUESTS_ALLOWED) return NO;
    const request = startLiveSchema.safeParse(body);
    if (!request.success) return NO;
    const principal = await this.sessions.authenticate(request.data.accessToken);
    if (!principal) return NO;
    const room = ownRoom({ userId: principal.user.id, audience: audienceOf(principal) });
    const { own } = client.data;
    // Someone else signed in on the same page.
    if (own && own !== room) await this.leave(client, own);
    client.data.own = room;
    return this.join(client, room);
  }

  @SubscribeMessage('order.track')
  async track(client: Client, body: unknown): Promise<{ ok: boolean }> {
    if (!this.isLive || ++client.data.requests > REQUESTS_ALLOWED) return NO;
    const request = trackOrderSchema.safeParse(body);
    if (!request.success) return NO;
    const { orderId, accessToken } = request.data;
    const principal = await this.sessions.authenticate(accessToken);
    if (!principal) return NO;
    const where = { id: orderId, customerId: principal.user.id };
    if (!(await this.prisma.order.count({ where }))) return NO;
    return this.join(client, orderRoom(orderId));
  }

  announce(listener: Listener, name: LiveEventName, event: LiveEvent): void {
    this.server.to(ownRoom(listener)).emit(name, event);
  }

  sendLocation(orderId: string, location: RiderLocation): void {
    this.server.to(orderRoom(orderId)).emit('delivery.location', { orderId, location });
  }

  /** Once an order is handed over, where its partner goes next is nobody's business. */
  stopTracking(orderId: string): void {
    this.server.in(orderRoom(orderId)).socketsLeave(orderRoom(orderId));
  }

  /** For a few minutes, or a few more. */
  private async join(client: Client, room: string): Promise<{ ok: boolean }> {
    // Gone while we looked. A timer would outlive it.
    if (!client.connected) return NO;
    const { rooms } = client.data;
    clearTimeout(rooms.get(room));
    rooms.set(room, setTimeout(() => void this.leave(client, room), LISTENING_LASTS_MS).unref());
    await client.join(room);
    return YES;
  }

  private async leave(client: Client, room: string): Promise<void> {
    clearTimeout(client.data.rooms.get(room));
    client.data.rooms.delete(room);
    await client.leave(room);
  }
}

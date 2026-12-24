import { type OnGatewayConnection, WebSocketGateway } from '@nestjs/websockets';
import type { ClientToServerEvents, ServerToClientEvents } from '@tastora/types';
import type { Socket } from 'socket.io';

/**
 * Connections are anonymous until authentication exists (Phase 2), so nothing
 * user-specific may be emitted here yet.
 */
@WebSocketGateway()
export class RealtimeGateway implements OnGatewayConnection {
  handleConnection(client: Socket<ClientToServerEvents, ServerToClientEvents>): void {
    client.emit('system.ready', { serverTime: new Date().toISOString() });
  }
}

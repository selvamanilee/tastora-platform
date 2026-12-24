import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { LiveRelay } from './live-relay.service';
import { RealtimeGateway } from './realtime.gateway';

@Module({
  imports: [AuthModule],
  providers: [RealtimeGateway, LiveRelay],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}

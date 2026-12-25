import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminUsersModule } from './admin-users/admin-users.module';
import { AccessGuard } from './auth/access.guard';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CacheModule } from './cache/cache.module';
import { RedisService } from './cache/redis.service';
import { StorableTextPipe } from './common/storable-text.pipe';
import { ApiExceptionFilter } from './common/api-exception.filter';
import { LoggerModule } from './common/logger.module';
import { RedisThrottlerStorage } from './common/redis-throttler-storage';
import { ConfigModule } from './config/config.module';
import { CuisinesModule } from './cuisines/cuisines.module';
import { DatabaseModule } from './database/database.module';
import { DeliveryModule } from './delivery/delivery.module';
import { DiscoveryModule } from './discovery/discovery.module';
import { HealthModule } from './health/health.module';
import { LiveModule } from './live/live.module';
import { MessagingModule } from './messaging/messaging.module';
import { OrderingModule } from './ordering/ordering.module';
import { MetricsModule } from './metrics/metrics.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OrdersModule } from './orders/orders.module';
import { PaymentsModule } from './payments/payments.module';
import { RealtimeModule } from './realtime/realtime.module';
import { RestaurantsModule } from './restaurants/restaurants.module';
import { ReportsModule } from './reports/reports.module';
import { SettlementsModule } from './settlements/settlements.module';
import { StorageModule } from './storage/storage.module';
import { SupportModule } from './support/support.module';
import { TrackingModule } from './tracking/tracking.module';

@Module({
  imports: [
    ConfigModule,
    LoggerModule,
    ThrottlerModule.forRootAsync({
      imports: [CacheModule],
      inject: [RedisService],
      useFactory: (redis: RedisService) => ({
        throttlers: [{ ttl: 60_000, limit: 120 }],
        storage: new RedisThrottlerStorage(redis),
      }),
    }),
    DatabaseModule,
    CacheModule,
    MessagingModule,
    LiveModule,
    AuthModule,
    AdminUsersModule,
    AuditModule,
    HealthModule,
    MetricsModule,
    CuisinesModule,
    StorageModule,
    RestaurantsModule,
    DiscoveryModule,
    OrderingModule,
    PaymentsModule,
    OrdersModule,
    NotificationsModule,
    DeliveryModule,
    SettlementsModule,
    SupportModule,
    ReportsModule,
    TrackingModule,
    RealtimeModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AccessGuard },
    { provide: APP_PIPE, useClass: StorableTextPipe },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class AppModule {}

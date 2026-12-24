import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminUsersModule } from './admin-users/admin-users.module';
import { AccessGuard } from './auth/access.guard';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CacheModule } from './cache/cache.module';
import { ApiExceptionFilter } from './common/api-exception.filter';
import { LoggerModule } from './common/logger.module';
import { ConfigModule } from './config/config.module';
import { CuisinesModule } from './cuisines/cuisines.module';
import { DatabaseModule } from './database/database.module';
import { DeliveryModule } from './delivery/delivery.module';
import { DiscoveryModule } from './discovery/discovery.module';
import { HealthModule } from './health/health.module';
import { OrderingModule } from './ordering/ordering.module';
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
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    DatabaseModule,
    CacheModule,
    AuthModule,
    AdminUsersModule,
    AuditModule,
    HealthModule,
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
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class AppModule {}

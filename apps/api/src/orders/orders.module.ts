import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { OrderingModule } from '../ordering/ordering.module';
import { PaymentsModule } from '../payments/payments.module';
import { RestaurantsModule } from '../restaurants/restaurants.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { AdminOrdersController } from './admin-orders.controller';
import { AdminOrdersService } from './admin-orders.service';
import { CustomerOrdersController } from './customer-orders.controller';
import { CustomerOrdersService } from './customer-orders.service';
import { KitchenController } from './kitchen.controller';
import { KitchenService } from './kitchen.service';
import { OrderJobsService } from './order-jobs.service';

/** What happens to an order after checkout. */
@Module({
  imports: [NotificationsModule, OrderingModule, PaymentsModule, RealtimeModule, RestaurantsModule],
  controllers: [CustomerOrdersController, KitchenController, AdminOrdersController],
  providers: [CustomerOrdersService, KitchenService, OrderJobsService, AdminOrdersService],
})
export class OrdersModule {}

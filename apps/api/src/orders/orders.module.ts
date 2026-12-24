import { Module } from '@nestjs/common';
import { OrderingModule } from '../ordering/ordering.module';
import { PaymentsModule } from '../payments/payments.module';
import { RestaurantsModule } from '../restaurants/restaurants.module';
import { CustomerOrdersController } from './customer-orders.controller';
import { CustomerOrdersService } from './customer-orders.service';
import { KitchenController } from './kitchen.controller';
import { KitchenService } from './kitchen.service';
import { OrderJobsService } from './order-jobs.service';

/** What happens to an order after checkout. */
@Module({
  imports: [OrderingModule, PaymentsModule, RestaurantsModule],
  controllers: [CustomerOrdersController, KitchenController],
  providers: [CustomerOrdersService, KitchenService, OrderJobsService],
})
export class OrdersModule {}

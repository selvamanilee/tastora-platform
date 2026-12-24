import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { AddressesService } from './addresses.service';
import { AssignmentsService } from './assignments.service';
import { CartController } from './cart.controller';
import { CartService } from './cart.service';
import { ChargesService } from './charges.service';
import { CheckoutController } from './checkout.controller';
import { CheckoutService } from './checkout.service';
import { CommissionService } from './commission.service';
import { CouponsService } from './coupons.service';
import { OrderStatusService } from './order-status.service';
import { OrderViewsService } from './order-views.service';
import { OrderingAdminController } from './ordering-admin.controller';
import { PaymentMethodsService } from './payment-methods.service';

@Module({
  imports: [NotificationsModule],
  controllers: [CartController, CheckoutController, OrderingAdminController],
  providers: [
    CartService,
    CheckoutService,
    CouponsService,
    ChargesService,
    CommissionService,
    AddressesService,
    OrderViewsService,
    OrderStatusService,
    AssignmentsService,
    PaymentMethodsService,
  ],
  exports: [
    AssignmentsService,
    CartService,
    CommissionService,
    OrderStatusService,
    OrderViewsService,
    PaymentMethodsService,
  ],
})
export class OrderingModule {}

import { Module } from '@nestjs/common';
import { AddressesService } from './addresses.service';
import { CartController } from './cart.controller';
import { CartService } from './cart.service';
import { ChargesService } from './charges.service';
import { CheckoutController } from './checkout.controller';
import { CheckoutService } from './checkout.service';
import { CouponsService } from './coupons.service';
import { OrderViewsService } from './order-views.service';
import { OrderingAdminController } from './ordering-admin.controller';
import { PaymentMethodsService } from './payment-methods.service';

@Module({
  controllers: [CartController, CheckoutController, OrderingAdminController],
  providers: [
    CartService,
    CheckoutService,
    CouponsService,
    ChargesService,
    AddressesService,
    OrderViewsService,
    PaymentMethodsService,
  ],
  exports: [OrderViewsService, PaymentMethodsService],
})
export class OrderingModule {}

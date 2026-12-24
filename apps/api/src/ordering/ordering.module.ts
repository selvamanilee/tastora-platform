import { Module } from '@nestjs/common';
import { AddressesService } from './addresses.service';
import { CartController } from './cart.controller';
import { CartService } from './cart.service';
import { ChargesService } from './charges.service';
import { CheckoutController } from './checkout.controller';
import { CheckoutService } from './checkout.service';
import { CouponsService } from './coupons.service';
import { OrderingAdminController } from './ordering-admin.controller';

@Module({
  controllers: [CartController, CheckoutController, OrderingAdminController],
  providers: [CartService, CheckoutService, CouponsService, ChargesService, AddressesService],
})
export class OrderingModule {}

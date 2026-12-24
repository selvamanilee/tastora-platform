import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AddressInput,
  addressListSchema,
  addressResponseSchema,
  addressSchema,
  type CheckoutInput,
  checkoutSchema,
  orderSchema,
  type QuoteInput,
  quoteResponseSchema,
  quoteSchema,
} from '@tastora/schemas';
import { Auth, type Principal } from '../auth/access.decorators';
import { ApiContract, ValidBody } from '../common/zod';
import { AddressesService } from './addresses.service';
import { CheckoutService } from './checkout.service';
import { OrderViewsService } from './order-views.service';

const Id = () => Param('id', ParseUUIDPipe);

/** Always limited to the signed-in person's own addresses and orders. */
@ApiTags('Checkout')
@ApiBearerAuth()
@Controller()
export class CheckoutController {
  constructor(
    private readonly addresses: AddressesService,
    private readonly orders: CheckoutService,
    private readonly views: OrderViewsService,
  ) {}

  @Get('addresses')
  @ApiOperation({ summary: 'Your addresses, the latest first' })
  @ApiContract({ response: addressListSchema })
  listAddresses(@Auth() { user }: Principal) {
    return this.addresses.list(user.id);
  }

  @Post('addresses')
  @ApiOperation({ summary: 'Save an address' })
  @ApiContract({ body: addressSchema, response: addressResponseSchema })
  createAddress(@Auth() { user }: Principal, @ValidBody(addressSchema) input: AddressInput) {
    return this.addresses.create(user.id, input);
  }

  @Put('addresses/:id')
  @ApiOperation({ summary: 'Replace an address' })
  @ApiContract({ body: addressSchema, response: addressResponseSchema })
  updateAddress(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(addressSchema) input: AddressInput,
  ) {
    return this.addresses.update(user.id, id, input);
  }

  @Delete('addresses/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove an address. Orders keep their copy' })
  removeAddress(@Auth() { user }: Principal, @Id() id: string) {
    return this.addresses.remove(user.id, id);
  }

  @Post('checkout/quote')
  @HttpCode(200)
  @ApiOperation({ summary: 'The full bill for your cart, delivered to an address' })
  @ApiContract({ body: quoteSchema, response: quoteResponseSchema })
  quote(@Auth() { user }: Principal, @ValidBody(quoteSchema) { addressId }: QuoteInput) {
    return this.orders.quote(user.id, addressId);
  }

  @Post('checkout')
  @ApiOperation({ summary: 'Order what is in your cart. Repeating a key returns the same order' })
  @ApiContract({ body: checkoutSchema, response: orderSchema })
  checkout(@Auth() { user }: Principal, @ValidBody(checkoutSchema) input: CheckoutInput) {
    return this.orders.checkout(user, input);
  }

  @Get('orders/:id')
  @ApiOperation({ summary: 'One of your orders' })
  @ApiContract({ response: orderSchema })
  getOrder(@Auth() { user }: Principal, @Id() id: string) {
    return this.views.get(user.id, id);
  }
}

import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  type AddCartItemInput,
  addCartItemSchema,
  type ApplyCouponInput,
  applyCouponSchema,
  cartProblemsSchema,
  currentCartSchema,
  type UpdateCartItemInput,
  updateCartItemSchema,
} from '@tastora/schemas';
import { Auth, type Principal } from '../auth/access.decorators';
import { ApiContract, ValidBody } from '../common/zod';
import { CartService } from './cart.service';

/** Slows down guessing codes. */
const COUPON_TRIES = { default: { limit: 20, ttl: 60_000 } };

/** Everyone signed in is a customer with one cart, and reaches only that. */
@ApiTags('Cart')
@ApiBearerAuth()
@Controller('cart')
export class CartController {
  constructor(private readonly carts: CartService) {}

  @Get()
  @ApiOperation({ summary: 'Your cart, at the current prices, and what stops it being ordered' })
  @ApiContract({ response: currentCartSchema })
  get(@Auth() { user }: Principal) {
    return this.carts.get(user.id);
  }

  @Delete()
  @ApiOperation({ summary: 'Empty your cart' })
  @ApiContract({ response: currentCartSchema })
  clear(@Auth() { user }: Principal) {
    return this.carts.clear(user.id);
  }

  @Post('items')
  @ApiOperation({ summary: 'Add a dish. The same dish and options add to its line' })
  @ApiContract({ body: addCartItemSchema, response: currentCartSchema })
  add(@Auth() { user }: Principal, @ValidBody(addCartItemSchema) input: AddCartItemInput) {
    return this.carts.add(user.id, input);
  }

  @Patch('items/:id')
  @ApiOperation({ summary: 'Change how many of a line to order' })
  @ApiContract({ body: updateCartItemSchema, response: currentCartSchema })
  setQuantity(
    @Auth() { user }: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @ValidBody(updateCartItemSchema) { quantity }: UpdateCartItemInput,
  ) {
    return this.carts.setQuantity(user.id, id, quantity);
  }

  @Delete('items/:id')
  @ApiOperation({ summary: 'Remove a line' })
  @ApiContract({ response: currentCartSchema })
  removeItem(@Auth() { user }: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.carts.removeItem(user.id, id);
  }

  @Put('coupon')
  @Throttle(COUPON_TRIES)
  @ApiOperation({ summary: 'Use a coupon' })
  @ApiContract({ body: applyCouponSchema, response: currentCartSchema })
  applyCoupon(
    @Auth() { user }: Principal,
    @ValidBody(applyCouponSchema) { code }: ApplyCouponInput,
  ) {
    return this.carts.applyCoupon(user.id, code);
  }

  @Delete('coupon')
  @ApiOperation({ summary: 'Stop using the coupon' })
  @ApiContract({ response: currentCartSchema })
  removeCoupon(@Auth() { user }: Principal) {
    return this.carts.removeCoupon(user.id);
  }

  @Post('validate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Only what stops your cart being ordered. Empty when nothing does' })
  @ApiContract({ response: cartProblemsSchema })
  validate(@Auth() { user }: Principal) {
    return this.carts.problems(user.id);
  }
}

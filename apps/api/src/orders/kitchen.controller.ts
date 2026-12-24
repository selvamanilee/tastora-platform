import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AcceptOrderInput,
  acceptOrderSchema,
  type KitchenStepInput,
  kitchenStepSchema,
  type RestaurantOrderListQuery,
  restaurantOrderListQuerySchema,
  restaurantOrderPageSchema,
  restaurantOrderSchema,
  type StopOrderInput,
  stopOrderSchema,
} from '@tastora/schemas';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { Frequent } from '../common/frequent';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { KitchenService } from './kitchen.service';

const Id = () => Param('id', ParseUUIDPipe);

/** Everything here works on orders of the signed-in owner's own restaurant. */
@ApiTags('Restaurant orders')
@ApiBearerAuth()
@RequirePermission('restaurant:manage')
@Controller('restaurant/orders')
export class KitchenController {
  constructor(private readonly kitchen: KitchenService) {}

  @Get()
  @Frequent()
  @ApiOperation({ summary: 'The kitchen’s queue, or finished orders' })
  @ApiContract({ query: restaurantOrderListQuerySchema, response: restaurantOrderPageSchema })
  list(
    @Auth() { user }: Principal,
    @ValidQuery(restaurantOrderListQuerySchema) query: RestaurantOrderListQuery,
  ) {
    return this.kitchen.list(user.id, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One order' })
  @ApiContract({ response: restaurantOrderSchema })
  get(@Auth() { user }: Principal, @Id() id: string) {
    return this.kitchen.get(user.id, id);
  }

  @Post(':id/accept')
  @HttpCode(200)
  @ApiOperation({ summary: 'Take a new order, and say how long it will take' })
  @ApiContract({ body: acceptOrderSchema, response: restaurantOrderSchema })
  accept(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(acceptOrderSchema) { prepMinutes }: AcceptOrderInput,
  ) {
    return this.kitchen.accept(user.id, id, prepMinutes);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Turn down a new order. Refunds the customer in full' })
  @ApiContract({ body: stopOrderSchema, response: restaurantOrderSchema })
  reject(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(stopOrderSchema) { reason }: StopOrderInput,
  ) {
    return this.kitchen.reject(user.id, id, reason);
  }

  @Post(':id/status')
  @HttpCode(200)
  @ApiOperation({ summary: 'Move an accepted order on: preparing, then ready' })
  @ApiContract({ body: kitchenStepSchema, response: restaurantOrderSchema })
  advance(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(kitchenStepSchema) { status }: KitchenStepInput,
  ) {
    return this.kitchen.advance(user.id, id, status);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Stop an order that was accepted. Refunds the customer in full' })
  @ApiContract({ body: stopOrderSchema, response: restaurantOrderSchema })
  cancel(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(stopOrderSchema) { reason }: StopOrderInput,
  ) {
    return this.kitchen.cancel(user.id, id, reason);
  }
}

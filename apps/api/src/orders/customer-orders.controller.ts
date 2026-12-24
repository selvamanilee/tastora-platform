import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type OrderListQuery,
  orderListQuerySchema,
  orderPageSchema,
  orderSchema,
  orderTimelineSchema,
  reorderedSchema,
  type ReorderInput,
  reorderSchema,
} from '@tastora/schemas';
import { Auth, type Principal } from '../auth/access.decorators';
import { Frequent } from '../common/frequent';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { OrderViewsService } from '../ordering/order-views.service';
import { CustomerOrdersService } from './customer-orders.service';

const Id = () => Param('id', ParseUUIDPipe);

/** Everything here works on the signed-in customer's own orders. Anyone else's read as not found. */
@ApiTags('Orders')
@ApiBearerAuth()
@Controller('orders')
export class CustomerOrdersController {
  constructor(
    private readonly orders: CustomerOrdersService,
    private readonly views: OrderViewsService,
  ) {}

  @Get()
  @Frequent()
  @ApiOperation({ summary: 'Your orders, the latest first' })
  @ApiContract({ query: orderListQuerySchema, response: orderPageSchema })
  list(@Auth() { user }: Principal, @ValidQuery(orderListQuerySchema) query: OrderListQuery) {
    return this.views.list(user.id, query);
  }

  @Get(':id')
  @Frequent()
  @ApiOperation({ summary: 'One of your orders' })
  @ApiContract({ response: orderSchema })
  get(@Auth() { user }: Principal, @Id() id: string) {
    return this.views.get(user.id, id);
  }

  @Get(':id/timeline')
  @ApiOperation({ summary: 'Every status an order has had' })
  @ApiContract({ response: orderTimelineSchema })
  timeline(@Auth() { user }: Principal, @Id() id: string) {
    return this.orders.timeline(user.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cancel, until the kitchen starts cooking. Refunds in full' })
  @ApiContract({ response: orderSchema })
  cancel(@Auth() { user }: Principal, @Id() id: string) {
    return this.orders.cancel(user.id, id);
  }

  @Post(':id/reorder')
  @HttpCode(200)
  @ApiOperation({ summary: 'Put the same dishes in your cart, at today’s prices' })
  @ApiContract({ body: reorderSchema, response: reorderedSchema })
  reorder(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(reorderSchema) { replace }: ReorderInput,
  ) {
    return this.orders.reorder(user.id, id, replace);
  }
}

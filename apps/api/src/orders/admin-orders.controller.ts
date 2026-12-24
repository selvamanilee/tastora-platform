import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AdminOrderListQuery,
  adminOrderListQuerySchema,
  adminOrderPageSchema,
  adminOrderSchema,
  type FinishOrderInput,
  finishOrderSchema,
  type ReasonInput,
  reasonSchema,
} from '@tastora/schemas';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { AdminOrdersService } from './admin-orders.service';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('Admin: orders')
@ApiBearerAuth()
@RequirePermission('orders:manage')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly orders: AdminOrdersService) {}

  @Get()
  @RequirePermission('orders:read')
  @ApiOperation({ summary: 'Search orders by number, restaurant or customer' })
  @ApiContract({ query: adminOrderListQuerySchema, response: adminOrderPageSchema })
  list(@ValidQuery(adminOrderListQuerySchema) query: AdminOrderListQuery) {
    return this.orders.list(query);
  }

  @Get(':id')
  @RequirePermission('orders:read')
  @ApiOperation({ summary: 'Everything about one order' })
  @ApiContract({ response: adminOrderSchema })
  get(@Id() id: string) {
    return this.orders.get(id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Stop an order that has not been collected, and refund it' })
  @ApiContract({ body: reasonSchema, response: adminOrderSchema })
  stop(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(reasonSchema) { reason }: ReasonInput,
  ) {
    return this.orders.stop(user.id, id, reason);
  }

  @Post(':id/release-partner')
  @HttpCode(200)
  @ApiOperation({ summary: 'Take an order from a partner who has not collected it' })
  @ApiContract({ body: reasonSchema, response: adminOrderSchema })
  release(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(reasonSchema) { reason }: ReasonInput,
  ) {
    return this.orders.release(user.id, id, reason);
  }

  @Post(':id/finish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Say what became of an order that its partner did not finish' })
  @ApiContract({ body: finishOrderSchema, response: adminOrderSchema })
  finish(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(finishOrderSchema) input: FinishOrderInput,
  ) {
    return this.orders.finish(user.id, id, input);
  }
}

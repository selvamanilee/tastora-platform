import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AdjustmentInput,
  adjustmentInputSchema,
  adjustmentSchema,
  type CommissionListQuery,
  commissionListQuerySchema,
  commissionPageSchema,
  type CreateSettlementsInput,
  createSettlementsSchema,
  type PaySettlementInput,
  paySettlementSchema,
  type ReasonInput,
  reasonSchema,
  settlementListSchema,
  type SettlementListQuery,
  settlementListQuerySchema,
  settlementPageSchema,
  settlementSchema,
  type SettlementsDueQuery,
  settlementsDueQuerySchema,
  settlementsDueSchema,
} from '@tastora/schemas';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { SettlementsService } from './settlements.service';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('Admin: settlements')
@ApiBearerAuth()
@RequirePermission('settlements:manage')
@Controller('admin')
export class AdminSettlementsController {
  constructor(private readonly settlements: SettlementsService) {}

  @Get('commissions')
  @RequirePermission('settlements:read')
  @ApiOperation({ summary: 'What each delivered order earned, the latest first' })
  @ApiContract({ query: commissionListQuerySchema, response: commissionPageSchema })
  commissions(@ValidQuery(commissionListQuerySchema) query: CommissionListQuery) {
    return this.settlements.listCommissions(query);
  }

  @Get('settlements')
  @RequirePermission('settlements:read')
  @ApiOperation({ summary: 'Payments to restaurants, the latest first' })
  @ApiContract({ query: settlementListQuerySchema, response: settlementPageSchema })
  list(@ValidQuery(settlementListQuerySchema) query: SettlementListQuery) {
    return this.settlements.list(query);
  }

  @Get('settlements/due')
  @RequirePermission('settlements:read')
  @ApiOperation({ summary: 'What restaurants are owed for orders up to a day' })
  @ApiContract({ query: settlementsDueQuerySchema, response: settlementsDueSchema })
  due(@ValidQuery(settlementsDueQuerySchema) { until }: SettlementsDueQuery) {
    return this.settlements.due(until);
  }

  @Get('settlements/:id')
  @RequirePermission('settlements:read')
  @ApiOperation({ summary: 'One settlement, with every order in it' })
  @ApiContract({ response: settlementSchema })
  get(@Id() id: string) {
    return this.settlements.get(id);
  }

  @Post('settlements')
  @ApiOperation({ summary: 'Prepare settlements for restaurants, up to a day that is over' })
  @ApiContract({ body: createSettlementsSchema, response: settlementListSchema })
  create(
    @Auth() { user }: Principal,
    @ValidBody(createSettlementsSchema) input: CreateSettlementsInput,
  ) {
    return this.settlements.create(user.id, input);
  }

  @Post('settlements/:id/pay')
  @HttpCode(200)
  @ApiOperation({ summary: 'Record that the bank transfer was made' })
  @ApiContract({ body: paySettlementSchema, response: settlementSchema })
  pay(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(paySettlementSchema) { reference }: PaySettlementInput,
  ) {
    return this.settlements.pay(user.id, id, reference);
  }

  @Post('settlements/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Give up a settlement that was not paid' })
  @ApiContract({ body: reasonSchema, response: settlementSchema })
  cancel(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(reasonSchema) { reason }: ReasonInput,
  ) {
    return this.settlements.cancel(user.id, id, reason);
  }

  @Post('restaurants/:id/adjustments')
  @HttpCode(200)
  @ApiOperation({ summary: 'Add to what a restaurant is owed, or take from it' })
  @ApiContract({ body: adjustmentInputSchema, response: adjustmentSchema })
  adjust(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(adjustmentInputSchema) input: AdjustmentInput,
  ) {
    return this.settlements.adjust(user.id, id, input);
  }
}

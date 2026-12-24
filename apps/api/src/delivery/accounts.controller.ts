import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  partnerAccountSchema,
  type PartnerBalanceListQuery,
  partnerBalanceListQuerySchema,
  partnerBalancePageSchema,
  type TransferInput,
  transferInputSchema,
} from '@tastora/schemas';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { PartnerAccountsService } from './accounts.service';

@ApiTags('Admin: settlements')
@ApiBearerAuth()
@Controller('admin')
export class PartnerAccountsController {
  constructor(private readonly accounts: PartnerAccountsService) {}

  @Get('partner-balances')
  @RequirePermission('settlements:read')
  @ApiOperation({ summary: 'What Tastora and each delivery partner owe each other' })
  @ApiContract({ query: partnerBalanceListQuerySchema, response: partnerBalancePageSchema })
  list(@ValidQuery(partnerBalanceListQuerySchema) query: PartnerBalanceListQuery) {
    return this.accounts.list(query);
  }

  @Post('delivery-partners/:id/transfers')
  @HttpCode(200)
  @RequirePermission('settlements:manage')
  @ApiOperation({ summary: 'Record a payment to a partner, or cash from one' })
  @ApiContract({ body: transferInputSchema, response: partnerAccountSchema })
  record(
    @Auth() { user }: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @ValidBody(transferInputSchema) input: TransferInput,
  ) {
    return this.accounts.record(user.id, id, input);
  }
}

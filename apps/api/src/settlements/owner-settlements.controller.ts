import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type OwnSettlementListQuery,
  ownSettlementListQuerySchema,
  restaurantAccountSchema,
  settlementPageSchema,
  settlementSchema,
} from '@tastora/schemas';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidQuery } from '../common/zod';
import type { Prisma } from '../generated/prisma/client';
import { RestaurantAccessService } from '../restaurants/restaurant-access.service';
import { SettlementsService } from './settlements.service';

/** Owners do not see settlements that staff gave up: their orders come back in the next one. */
const theirs = (restaurantId: string) =>
  ({ restaurantId, status: { not: 'cancelled' } }) satisfies Prisma.SettlementWhereInput;

@ApiTags('Restaurant: money')
@ApiBearerAuth()
@RequirePermission('restaurant:manage')
@Controller('restaurant')
export class OwnerSettlementsController {
  constructor(
    private readonly settlements: SettlementsService,
    private readonly access: RestaurantAccessService,
  ) {}

  @Get('account')
  @ApiOperation({ summary: 'What you earned that is not in a settlement yet, and your rate' })
  @ApiContract({ response: restaurantAccountSchema })
  async account(@Auth() { user }: Principal) {
    return this.settlements.account(await this.access.idFor(user.id));
  }

  @Get('settlements')
  @ApiOperation({ summary: 'Payments from Tastora, the latest first' })
  @ApiContract({ query: ownSettlementListQuerySchema, response: settlementPageSchema })
  async list(
    @Auth() { user }: Principal,
    @ValidQuery(ownSettlementListQuerySchema) query: OwnSettlementListQuery,
  ) {
    const only = theirs(await this.access.idFor(user.id));
    return this.settlements.list({ ...query, search: '' }, only);
  }

  @Get('settlements/:id')
  @ApiOperation({ summary: 'One payment, with every order in it' })
  @ApiContract({ response: settlementSchema })
  async get(@Auth() { user }: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.settlements.get(id, theirs(await this.access.idFor(user.id)));
  }
}

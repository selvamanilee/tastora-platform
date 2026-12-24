import { Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AdminBranchListQuery,
  adminBranchListQuerySchema,
  adminBranchPageSchema,
  adminBranchSchema,
  type BranchAcceptingInput,
  branchAcceptingSchema,
} from '@tastora/schemas';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { AdminBranchesService } from './admin-branches.service';

@ApiTags('Admin: restaurants')
@ApiBearerAuth()
@Controller('admin/branches')
export class AdminBranchesController {
  constructor(private readonly branches: AdminBranchesService) {}

  @Get()
  @RequirePermission('restaurants:read')
  @ApiOperation({ summary: 'Search branches by name, restaurant, city, pincode or phone' })
  @ApiContract({ query: adminBranchListQuerySchema, response: adminBranchPageSchema })
  list(@ValidQuery(adminBranchListQuerySchema) query: AdminBranchListQuery) {
    return this.branches.list(query);
  }

  @Put(':id/accepting-orders')
  @RequirePermission('restaurants:review')
  @ApiOperation({ summary: 'Stop new orders at a branch, or let them in again' })
  @ApiContract({ body: branchAcceptingSchema, response: adminBranchSchema })
  setAccepting(
    @Auth() { user }: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @ValidBody(branchAcceptingSchema) input: BranchAcceptingInput,
  ) {
    return this.branches.setAccepting(user.id, id, input);
  }
}

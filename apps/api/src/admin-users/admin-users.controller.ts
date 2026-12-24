import { Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  type SetRolesInput,
  setRolesSchema,
  type UserListQuery,
  userListQuerySchema,
  userPageSchema,
  userSummarySchema,
} from '@tastora/schemas';
import type { Page, UserSummary } from '@tastora/types';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { AdminUsersService } from './admin-users.service';

@ApiTags('Admin: users')
@ApiBearerAuth()
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  @RequirePermission('users:read')
  @ApiOperation({ summary: 'Search users by name, email or phone' })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number })
  @ApiContract({ response: userPageSchema })
  list(@ValidQuery(userListQuerySchema) query: UserListQuery): Promise<Page<UserSummary>> {
    return this.users.list(query);
  }

  @Put(':id/roles')
  @RequirePermission('users:manage-roles')
  @ApiOperation({ summary: 'Replace another user’s roles' })
  @ApiContract({ body: setRolesSchema, response: userSummarySchema })
  setRoles(
    @Auth() { user }: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @ValidBody(setRolesSchema) { roles }: SetRolesInput,
  ): Promise<UserSummary> {
    return this.users.setRoles(user.id, id, roles);
  }
}

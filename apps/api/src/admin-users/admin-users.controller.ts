import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  adminUserSchema,
  type ReasonInput,
  reasonSchema,
  type SetRolesInput,
  setRolesSchema,
  type UserListQuery,
  userListQuerySchema,
  userPageSchema,
  userSummarySchema,
} from '@tastora/schemas';
import type { AdminUser, Page, UserSummary } from '@tastora/types';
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
  @ApiContract({ query: userListQuerySchema, response: userPageSchema })
  list(@ValidQuery(userListQuerySchema) query: UserListQuery): Promise<Page<UserSummary>> {
    return this.users.list(query);
  }

  @Get(':id')
  @RequirePermission('users:read')
  @ApiOperation({ summary: 'One person, with their latest orders' })
  @ApiContract({ response: adminUserSchema })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<AdminUser> {
    return this.users.get(id);
  }

  @Post(':id/suspend')
  @HttpCode(200)
  @RequirePermission('users:suspend')
  @ApiOperation({ summary: 'Sign someone out everywhere, and keep them out' })
  @ApiContract({ body: reasonSchema, response: adminUserSchema })
  suspend(
    @Auth() { user }: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @ValidBody(reasonSchema) { reason }: ReasonInput,
  ): Promise<AdminUser> {
    return this.users.setStatus(user, id, 'suspended', reason);
  }

  @Post(':id/reinstate')
  @HttpCode(200)
  @RequirePermission('users:suspend')
  @ApiOperation({ summary: 'Let a suspended person sign in again' })
  @ApiContract({ response: adminUserSchema })
  reinstate(
    @Auth() { user }: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AdminUser> {
    return this.users.setStatus(user, id, 'active');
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

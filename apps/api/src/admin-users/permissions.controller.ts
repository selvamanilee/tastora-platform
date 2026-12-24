import { Controller, Get, Param, ParseEnumPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import {
  type RolePermissionsInput,
  rolePermissionsInputSchema,
  rolePermissionsListSchema,
  rolePermissionsSchema,
} from '@tastora/schemas';
import { STAFF_ROLES, type StaffRole } from '@tastora/types';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody } from '../common/zod';
import { PermissionsService } from './permissions.service';

const NAMES = Object.fromEntries(STAFF_ROLES.map((role) => [role, role]));

@ApiTags('Admin: users')
@ApiBearerAuth()
@RequirePermission('permissions:manage')
@Controller('admin/permissions')
export class PermissionsController {
  constructor(private readonly permissions: PermissionsService) {}

  @Get()
  @ApiOperation({ summary: 'What each staff role may do' })
  @ApiContract({ response: rolePermissionsListSchema })
  list() {
    return this.permissions.list();
  }

  @Put(':role')
  @ApiOperation({ summary: 'Replace what a staff role may do. It applies at once' })
  @ApiParam({ name: 'role', enum: STAFF_ROLES })
  @ApiContract({ body: rolePermissionsInputSchema, response: rolePermissionsSchema })
  update(
    @Auth() { user }: Principal,
    @Param('role', new ParseEnumPipe(NAMES)) role: StaffRole,
    @ValidBody(rolePermissionsInputSchema) { permissions }: RolePermissionsInput,
  ) {
    return this.permissions.update(user.id, role, permissions);
  }
}

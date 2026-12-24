import { Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  adminCuisineListSchema,
  adminCuisineSchema,
  type CreateCuisineInput,
  createCuisineSchema,
  type UpdateCuisineInput,
  updateCuisineSchema,
} from '@tastora/schemas';
import type { AdminCuisine } from '@tastora/types';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody } from '../common/zod';
import { CuisinesService } from './cuisines.service';

@ApiTags('Admin: cuisines')
@ApiBearerAuth()
@RequirePermission('cuisines:manage')
@Controller('admin/cuisines')
export class AdminCuisinesController {
  constructor(private readonly cuisines: CuisinesService) {}

  @Get()
  @ApiOperation({ summary: 'Every cuisine, hidden ones included' })
  @ApiContract({ response: adminCuisineListSchema })
  list(): Promise<AdminCuisine[]> {
    return this.cuisines.listAll();
  }

  @Post()
  @ApiOperation({ summary: 'Add a cuisine at the end of the list' })
  @ApiContract({ body: createCuisineSchema, response: adminCuisineSchema })
  create(
    @Auth() { user }: Principal,
    @ValidBody(createCuisineSchema) { name }: CreateCuisineInput,
  ): Promise<AdminCuisine> {
    return this.cuisines.create(user.id, name);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename, reorder, hide or show a cuisine' })
  @ApiContract({ body: updateCuisineSchema, response: adminCuisineSchema })
  update(
    @Auth() { user }: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @ValidBody(updateCuisineSchema) input: UpdateCuisineInput,
  ): Promise<AdminCuisine> {
    return this.cuisines.update(user.id, id, input);
  }
}

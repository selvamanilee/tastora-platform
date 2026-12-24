import { Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AdminTicketListQuery,
  adminTicketListQuerySchema,
  adminTicketPageSchema,
  type AdminTicketReplyInput,
  adminTicketReplySchema,
  adminTicketSchema,
  type UpdateTicketInput,
  updateTicketSchema,
} from '@tastora/schemas';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { SupportService } from './support.service';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('Admin: support')
@ApiBearerAuth()
@RequirePermission('support:work')
@Controller('admin/support/tickets')
export class AdminSupportController {
  constructor(private readonly support: SupportService) {}

  @Get()
  @ApiOperation({ summary: 'Search questions by subject, person or order number' })
  @ApiContract({ query: adminTicketListQuerySchema, response: adminTicketPageSchema })
  list(
    @Auth() { user }: Principal,
    @ValidQuery(adminTicketListQuerySchema) query: AdminTicketListQuery,
  ) {
    return this.support.listForStaff(user.id, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One question, with answers and notes between staff' })
  @ApiContract({ response: adminTicketSchema })
  get(@Auth() { user }: Principal, @Id() id: string) {
    return this.support.getForStaff(user.id, id);
  }

  @Post(':id/messages')
  @ApiOperation({ summary: 'Answer the person, or leave a note for other staff' })
  @ApiContract({ body: adminTicketReplySchema, response: adminTicketSchema })
  answer(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(adminTicketReplySchema) input: AdminTicketReplyInput,
  ) {
    return this.support.answer(user.id, id, input);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Resolve, reopen, take or leave a question' })
  @ApiContract({ body: updateTicketSchema, response: adminTicketSchema })
  update(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(updateTicketSchema) change: UpdateTicketInput,
  ) {
    return this.support.update(user.id, id, change);
  }
}

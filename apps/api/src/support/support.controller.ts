import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CreateTicketInput,
  createTicketSchema,
  type TicketListQuery,
  ticketListQuerySchema,
  ticketPageSchema,
  type TicketReplyInput,
  ticketReplySchema,
  ticketSchema,
} from '@tastora/schemas';
import { Auth, type Principal } from '../auth/access.decorators';
import { Frequent } from '../common/frequent';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { audienceOf } from '../notifications/audience';
import { type Requester, SupportService } from './support.service';

const Id = () => Param('id', ParseUUIDPipe);
const requester = (principal: Principal): Requester => ({
  userId: principal.user.id,
  audience: audienceOf(principal),
});

/** For everyone signed in, about their own questions in the app they are using. */
@ApiTags('Support')
@ApiBearerAuth()
@Controller('support/tickets')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Get()
  @Frequent()
  @ApiOperation({ summary: 'Your questions, the latest first' })
  @ApiContract({ query: ticketListQuerySchema, response: ticketPageSchema })
  list(@Auth() principal: Principal, @ValidQuery(ticketListQuerySchema) query: TicketListQuery) {
    return this.support.list(requester(principal), query);
  }

  @Post()
  @ApiOperation({ summary: 'Ask for help, about one of your orders or anything else' })
  @ApiContract({ body: createTicketSchema, response: ticketSchema })
  create(@Auth() principal: Principal, @ValidBody(createTicketSchema) input: CreateTicketInput) {
    return this.support.create(requester(principal), input);
  }

  @Get(':id')
  @Frequent()
  @ApiOperation({ summary: 'One question, with its answers' })
  @ApiContract({ response: ticketSchema })
  get(@Auth() principal: Principal, @Id() id: string) {
    return this.support.get(requester(principal), id);
  }

  @Post(':id/messages')
  @ApiOperation({ summary: 'Add to a question. A resolved one is opened again' })
  @ApiContract({ body: ticketReplySchema, response: ticketSchema })
  reply(
    @Auth() principal: Principal,
    @Id() id: string,
    @ValidBody(ticketReplySchema) { message }: TicketReplyInput,
  ) {
    return this.support.reply(requester(principal), id, message);
  }

  @Post(':id/read')
  @HttpCode(204)
  @ApiOperation({ summary: 'Mark news about this question as read' })
  markRead(@Auth() principal: Principal, @Id() id: string): Promise<void> {
    return this.support.markRead(requester(principal), id);
  }
}

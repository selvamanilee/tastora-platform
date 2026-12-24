import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type MessageListQuery,
  messageListQuerySchema,
  messagingHealthSchema,
  notificationKindSchema,
  type NotificationTemplateInput,
  notificationTemplateInputSchema,
  notificationTemplateListSchema,
  notificationTemplateSchema,
  outgoingMessagePageSchema,
  outgoingMessageSchema,
} from '@tastora/schemas';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { notFound } from '../restaurants/restaurant-access.service';
import { AdminMessagesService } from './admin-messages.service';

@ApiTags('Admin: messages')
@ApiBearerAuth()
@RequirePermission('messages:manage')
@Controller('admin/messages')
export class AdminMessagesController {
  constructor(private readonly messages: AdminMessagesService) {}

  @Get()
  @ApiOperation({ summary: 'Emails, texts and push messages, the latest first' })
  @ApiContract({ query: messageListQuerySchema, response: outgoingMessagePageSchema })
  list(@ValidQuery(messageListQuerySchema) query: MessageListQuery) {
    return this.messages.list(query);
  }

  @Get('health')
  @ApiOperation({ summary: 'What was sent and what failed in the last 24 hours, and what waits' })
  @ApiContract({ response: messagingHealthSchema })
  health() {
    return this.messages.health();
  }

  @Post(':id/retry')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send a message that failed again' })
  @ApiContract({ response: outgoingMessageSchema })
  retry(@Auth() { user }: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.messages.retry(user.id, id);
  }

  @Get('templates')
  @ApiOperation({ summary: 'The wording of each notification, and how it is sent' })
  @ApiContract({ response: notificationTemplateListSchema })
  templates() {
    return this.messages.templates();
  }

  @Put('templates/:kind')
  @ApiOperation({ summary: 'Change the wording of a notification, or how it is sent' })
  @ApiContract({ body: notificationTemplateInputSchema, response: notificationTemplateSchema })
  changeTemplate(
    @Auth() { user }: Principal,
    @Param('kind') name: string,
    @ValidBody(notificationTemplateInputSchema) input: NotificationTemplateInput,
  ) {
    const kind = notificationKindSchema.safeParse(name);
    if (!kind.success) throw notFound('Notification');
    return this.messages.changeTemplate(user.id, kind.data, input);
  }
}

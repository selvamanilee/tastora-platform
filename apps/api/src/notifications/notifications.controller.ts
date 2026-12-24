import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  notificationListSchema,
  type ReadNotificationsInput,
  readNotificationsSchema,
} from '@tastora/schemas';
import { Auth, type Principal } from '../auth/access.decorators';
import { ApiContract, ValidBody } from '../common/zod';
import { NotificationsService } from './notifications.service';

/** A session's permissions depend on its app, so news for an owner's own orders stays apart. */
export const audienceOf = ({ user }: Principal) =>
  user.permissions.includes('restaurant:manage')
    ? 'partner'
    : user.permissions.includes('delivery:work')
      ? 'delivery'
      : 'customer';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Your latest news in this app, and how much of it is new' })
  @ApiContract({ response: notificationListSchema })
  list(@Auth() principal: Principal) {
    return this.notifications.list(principal.user.id, audienceOf(principal));
  }

  @Post('read')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark everything up to a moment as read' })
  @ApiContract({ body: readNotificationsSchema, response: notificationListSchema })
  markRead(
    @Auth() principal: Principal,
    @ValidBody(readNotificationsSchema) { until }: ReadNotificationsInput,
  ) {
    return this.notifications.markRead(principal.user.id, audienceOf(principal), until);
  }
}

import { Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type ContactSettingsInput,
  contactSettingsInputSchema,
  contactSettingsSchema,
  type ForgetPushDeviceInput,
  forgetPushDeviceSchema,
  notificationListSchema,
  type PushDeviceInput,
  pushDeviceSchema,
  type ReadNotificationsInput,
  readNotificationsSchema,
} from '@tastora/schemas';
import { Auth, type Principal } from '../auth/access.decorators';
import { Frequent } from '../common/frequent';
import { ApiContract, ValidBody } from '../common/zod';
import { audienceOf } from './audience';
import { ContactService } from './contact.service';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly contact: ContactService,
  ) {}

  @Get()
  @Frequent()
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

  @Get('settings')
  @ApiOperation({ summary: 'How you hear from Tastora outside the app' })
  @ApiContract({ response: contactSettingsSchema })
  settings(@Auth() { user }: Principal) {
    return this.contact.get(user.id);
  }

  @Patch('settings')
  @ApiOperation({ summary: 'Switch news by email or by text on or off' })
  @ApiContract({ body: contactSettingsInputSchema, response: contactSettingsSchema })
  updateSettings(
    @Auth() { user }: Principal,
    @ValidBody(contactSettingsInputSchema) input: ContactSettingsInput,
  ) {
    return this.contact.update(user.id, input);
  }

  @Post('devices')
  @HttpCode(204)
  @ApiOperation({ summary: 'Send news to this browser until you sign out here' })
  @ApiContract({ body: pushDeviceSchema })
  addDevice(
    @Auth() principal: Principal,
    @ValidBody(pushDeviceSchema) device: PushDeviceInput,
  ): Promise<void> {
    return this.contact.addDevice(principal, device);
  }

  @Delete('devices')
  @HttpCode(204)
  @ApiOperation({ summary: 'Stop sending news to a browser' })
  @ApiContract({ body: forgetPushDeviceSchema })
  removeDevice(
    @Auth() { user }: Principal,
    @ValidBody(forgetPushDeviceSchema) { endpoint }: ForgetPushDeviceInput,
  ): Promise<void> {
    return this.contact.removeDevice(user.id, endpoint);
  }
}

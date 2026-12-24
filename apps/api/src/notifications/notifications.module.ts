import { Module } from '@nestjs/common';
import { AdminMessagesController } from './admin-messages.controller';
import { AdminMessagesService } from './admin-messages.service';
import { ContactService } from './contact.service';
import { MessageQueueService } from './message-queue.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  controllers: [NotificationsController, AdminMessagesController],
  providers: [NotificationsService, ContactService, MessageQueueService, AdminMessagesService],
  exports: [NotificationsService],
})
export class NotificationsModule {}

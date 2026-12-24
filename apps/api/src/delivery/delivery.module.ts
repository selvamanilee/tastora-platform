import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OrderingModule } from '../ordering/ordering.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { StorageModule } from '../storage/storage.module';
import { PartnerAccountsController } from './accounts.controller';
import { PartnerAccountsService } from './accounts.service';
import { AdminDeliveryPartnersController, DeliveryPayController } from './admin.controller';
import { AdminDeliveryPartnersService } from './admin.service';
import { DeliveryController, DeliveryOnboardingController } from './delivery.controller';
import { DispatchService } from './dispatch.service';
import { DeliveryJobsService } from './jobs.service';
import { DeliveryPartnersService } from './partners.service';
import { DeliveryPayService } from './pay.service';

@Module({
  imports: [AuthModule, NotificationsModule, OrderingModule, RealtimeModule, StorageModule],
  controllers: [
    DeliveryController,
    DeliveryOnboardingController,
    AdminDeliveryPartnersController,
    DeliveryPayController,
    PartnerAccountsController,
  ],
  providers: [
    DeliveryPartnersService,
    DeliveryJobsService,
    PartnerAccountsService,
    DeliveryPayService,
    DispatchService,
    AdminDeliveryPartnersService,
  ],
})
export class DeliveryModule {}

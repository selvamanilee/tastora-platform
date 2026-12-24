import { Module } from '@nestjs/common';
import { ENV, type Env } from '../config/config.module';
import { OrderingModule } from '../ordering/ordering.module';
import { AdminPaymentsController } from './admin-payments.controller';
import { AdminPaymentsService } from './admin-payments.service';
import { GatewaySyncService } from './gateway-sync.service';
import { LedgerService } from './ledger.service';
import { PaymentGateway, RazorpayGateway } from './payment-gateway';
import { PaymentJobsService } from './payment-jobs.service';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { ReconciliationService } from './reconciliation.service';
import { RefundsService } from './refunds.service';
import { WebhookService } from './webhook.service';

@Module({
  imports: [OrderingModule],
  controllers: [PaymentsController, AdminPaymentsController],
  providers: [
    {
      provide: PaymentGateway,
      inject: [ENV],
      useFactory: (env: Env) => new RazorpayGateway(env),
    },
    LedgerService,
    RefundsService,
    GatewaySyncService,
    PaymentsService,
    WebhookService,
    ReconciliationService,
    PaymentJobsService,
    AdminPaymentsService,
  ],
  exports: [RefundsService],
})
export class PaymentsModule {}

import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AdminPaymentListQuery,
  adminPaymentListQuerySchema,
  adminPaymentPageSchema,
  adminPaymentSchema,
  type AdminRefundListQuery,
  adminRefundListQuerySchema,
  adminRefundPageSchema,
  type ReconcileInput,
  reconcileSchema,
  type ReconciliationListQuery,
  reconciliationListQuerySchema,
  reconciliationPageSchema,
  reconciliationSchema,
} from '@tastora/schemas';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { AdminPaymentsService } from './admin-payments.service';
import { ReconciliationService } from './reconciliation.service';

@ApiTags('Admin: payments')
@ApiBearerAuth()
@Controller('admin')
export class AdminPaymentsController {
  constructor(
    private readonly payments: AdminPaymentsService,
    private readonly reconciliation: ReconciliationService,
  ) {}

  @Get('payments')
  @RequirePermission('payments:read')
  @ApiOperation({ summary: 'Payments, the latest first' })
  @ApiContract({ query: adminPaymentListQuerySchema, response: adminPaymentPageSchema })
  list(@ValidQuery(adminPaymentListQuerySchema) query: AdminPaymentListQuery) {
    return this.payments.list(query);
  }

  @Get('payments/:id')
  @RequirePermission('payments:read')
  @ApiOperation({ summary: 'A payment, with every try and refund' })
  @ApiContract({ response: adminPaymentSchema })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.payments.get(id);
  }

  @Get('refunds')
  @RequirePermission('payments:read')
  @ApiOperation({ summary: 'Refunds, the latest first' })
  @ApiContract({ query: adminRefundListQuerySchema, response: adminRefundPageSchema })
  listRefunds(@ValidQuery(adminRefundListQuerySchema) query: AdminRefundListQuery) {
    return this.payments.listRefunds(query);
  }

  @Get('reconciliations')
  @RequirePermission('payments:read')
  @ApiOperation({ summary: 'Comparisons with Razorpay, the latest first' })
  @ApiContract({ query: reconciliationListQuerySchema, response: reconciliationPageSchema })
  listReconciliations(@ValidQuery(reconciliationListQuerySchema) query: ReconciliationListQuery) {
    return this.reconciliation.list(query);
  }

  @Get('reconciliations/:id')
  @RequirePermission('payments:read')
  @ApiOperation({ summary: 'One comparison, with what did not match' })
  @ApiContract({ response: reconciliationSchema })
  getReconciliation(@Param('id', ParseUUIDPipe) id: string) {
    return this.reconciliation.get(id);
  }

  @Post('reconciliations')
  @HttpCode(202)
  @RequirePermission('payments:manage')
  @ApiOperation({
    summary: 'Start comparing a day with Razorpay. Poll the result until it is done',
  })
  @ApiContract({ body: reconcileSchema, response: reconciliationSchema })
  reconcile(@Auth() { user }: Principal, @ValidBody(reconcileSchema) { day }: ReconcileInput) {
    return this.reconciliation.start(day, user.id);
  }
}

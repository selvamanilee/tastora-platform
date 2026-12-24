import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AdminDeliveryPartnerListQuery,
  adminDeliveryPartnerListQuerySchema,
  adminDeliveryPartnerPageSchema,
  adminDeliveryPartnerSchema,
  deliveryPaySchema,
  documentLinkSchema,
  type ReasonInput,
  reasonSchema,
  type ReviewDocumentInput,
  reviewDocumentSchema,
} from '@tastora/schemas';
import type { DeliveryPay } from '@tastora/types';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { AdminDeliveryPartnersService } from './admin.service';
import { DeliveryPayService } from './pay.service';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('Admin: delivery')
@ApiBearerAuth()
@RequirePermission('delivery-partners:review')
@Controller('admin/delivery-partners')
export class AdminDeliveryPartnersController {
  constructor(private readonly partners: AdminDeliveryPartnersService) {}

  @Get()
  @RequirePermission('delivery-partners:read')
  @ApiOperation({ summary: 'Search partners by name, contact or number plate' })
  @ApiContract({
    query: adminDeliveryPartnerListQuerySchema,
    response: adminDeliveryPartnerPageSchema,
  })
  list(@ValidQuery(adminDeliveryPartnerListQuerySchema) query: AdminDeliveryPartnerListQuery) {
    return this.partners.list(query);
  }

  @Get(':id')
  @RequirePermission('delivery-partners:read')
  @ApiOperation({ summary: 'One partner, with their documents and earnings' })
  @ApiContract({ response: adminDeliveryPartnerSchema })
  get(@Id() id: string) {
    return this.partners.get(id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Let a partner in review go online' })
  @ApiContract({ response: adminDeliveryPartnerSchema })
  approve(@Auth() { user }: Principal, @Id() id: string) {
    return this.partners.decide(user.id, id, 'approve');
  }

  @Post(':id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send an application back' })
  @ApiContract({ body: reasonSchema, response: adminDeliveryPartnerSchema })
  reject(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(reasonSchema) { reason }: ReasonInput,
  ) {
    return this.partners.decide(user.id, id, 'reject', reason);
  }

  @Post(':id/suspend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Stop offers. An order already collected can still be handed over' })
  @ApiContract({ body: reasonSchema, response: adminDeliveryPartnerSchema })
  suspend(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(reasonSchema) { reason }: ReasonInput,
  ) {
    return this.partners.decide(user.id, id, 'suspend', reason);
  }

  @Post(':id/reinstate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Let a suspended partner go online again' })
  @ApiContract({ response: adminDeliveryPartnerSchema })
  reinstate(@Auth() { user }: Principal, @Id() id: string) {
    return this.partners.decide(user.id, id, 'reinstate');
  }

  @Put(':id/documents/:documentId/review')
  @ApiOperation({ summary: 'Verify a document, or say what is wrong with it' })
  @ApiContract({ body: reviewDocumentSchema, response: adminDeliveryPartnerSchema })
  reviewDocument(
    @Auth() { user }: Principal,
    @Id() id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @ValidBody(reviewDocumentSchema) review: ReviewDocumentInput,
  ) {
    return this.partners.reviewDocument(user.id, id, documentId, review);
  }

  @Post(':id/documents/:documentId/open')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get a download link that lasts one minute. This is recorded' })
  @ApiContract({ response: documentLinkSchema })
  openDocument(
    @Auth() { user }: Principal,
    @Id() id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    return this.partners.openDocument(user.id, id, documentId);
  }
}

@ApiTags('Admin: delivery')
@ApiBearerAuth()
@RequirePermission('charges:manage')
@Controller('admin/delivery-pay')
export class DeliveryPayController {
  constructor(private readonly pay: DeliveryPayService) {}

  @Get()
  @ApiOperation({ summary: 'What delivery partners are paid for a trip' })
  @ApiContract({ response: deliveryPaySchema })
  get() {
    return this.pay.get();
  }

  @Put()
  @ApiOperation({ summary: 'Change it, for offers made from now on' })
  @ApiContract({ body: deliveryPaySchema, response: deliveryPaySchema })
  update(@Auth() { user }: Principal, @ValidBody(deliveryPaySchema) input: DeliveryPay) {
    return this.pay.update(user.id, input);
  }
}

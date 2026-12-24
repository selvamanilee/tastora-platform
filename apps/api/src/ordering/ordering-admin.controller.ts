import { Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type ChargesInput,
  chargesSchema,
  couponListSchema,
  couponSchema,
  type CreateCouponInput,
  createCouponSchema,
  type PaymentSettingsInput,
  paymentSettingsSchema,
  type UpdateCouponInput,
  updateCouponSchema,
} from '@tastora/schemas';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody } from '../common/zod';
import { ChargesService } from './charges.service';
import { CouponsService } from './coupons.service';
import { PaymentMethodsService } from './payment-methods.service';

@ApiTags('Admin: coupons and charges')
@ApiBearerAuth()
@Controller('admin')
export class OrderingAdminController {
  constructor(
    private readonly coupons: CouponsService,
    private readonly charges: ChargesService,
    private readonly methods: PaymentMethodsService,
  ) {}

  @Get('coupons')
  @RequirePermission('coupons:manage')
  @ApiOperation({ summary: 'Every coupon, the latest first' })
  @ApiContract({ response: couponListSchema })
  listCoupons() {
    return this.coupons.list();
  }

  @Post('coupons')
  @RequirePermission('coupons:manage')
  @ApiOperation({ summary: 'Create a coupon. Its terms cannot be changed later' })
  @ApiContract({ body: createCouponSchema, response: couponSchema })
  createCoupon(
    @Auth() { user }: Principal,
    @ValidBody(createCouponSchema) input: CreateCouponInput,
  ) {
    return this.coupons.create(user.id, input);
  }

  @Patch('coupons/:id')
  @RequirePermission('coupons:manage')
  @ApiOperation({ summary: 'Switch a coupon on or off' })
  @ApiContract({ body: updateCouponSchema, response: couponSchema })
  updateCoupon(
    @Auth() { user }: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @ValidBody(updateCouponSchema) { isActive }: UpdateCouponInput,
  ) {
    return this.coupons.setActive(user.id, id, isActive);
  }

  @Get('charges')
  @RequirePermission('charges:manage')
  @ApiOperation({ summary: 'Fees and tax rates' })
  @ApiContract({ response: chargesSchema })
  getCharges() {
    return this.charges.get();
  }

  @Put('charges')
  @RequirePermission('charges:manage')
  @ApiOperation({ summary: 'Change fees and tax rates for new orders' })
  @ApiContract({ body: chargesSchema, response: chargesSchema })
  updateCharges(@Auth() { user }: Principal, @ValidBody(chargesSchema) input: ChargesInput) {
    return this.charges.update(user.id, input);
  }

  @Get('payment-settings')
  @RequirePermission('charges:manage')
  @ApiOperation({ summary: 'Who may pay in cash' })
  @ApiContract({ response: paymentSettingsSchema })
  getPaymentSettings() {
    return this.methods.getSettings();
  }

  @Put('payment-settings')
  @RequirePermission('charges:manage')
  @ApiOperation({ summary: 'Change who may pay in cash' })
  @ApiContract({ body: paymentSettingsSchema, response: paymentSettingsSchema })
  updatePaymentSettings(
    @Auth() { user }: Principal,
    @ValidBody(paymentSettingsSchema) input: PaymentSettingsInput,
  ) {
    return this.methods.updateSettings(user.id, input);
  }
}

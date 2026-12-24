import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AttachDocumentInput,
  attachDocumentSchema,
  type AvailabilityInput,
  availabilitySchema,
  type CompleteDeliveryInput,
  completeDeliverySchema,
  currentJobSchema,
  type DeliveryHistoryQuery,
  deliveryHistoryQuerySchema,
  deliveryHistorySchema,
  type DeliveryPartnerInput,
  deliveryPartnerSchema,
  earningsSchema,
  type FailDeliveryInput,
  failDeliverySchema,
  ownDeliveryPartnerSchema,
  type RiderLocationInput,
  riderLocationInputSchema,
} from '@tastora/schemas';
import { DELIVERY_DOCUMENT_TYPES, type DeliveryDocumentType } from '@tastora/types';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { Frequent } from '../common/frequent';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { DeliveryJobsService } from './jobs.service';
import { DeliveryPartnersService } from './partners.service';

const Id = () => Param('id', ParseUUIDPipe);
const documentTypes = Object.fromEntries(DELIVERY_DOCUMENT_TYPES.map((type) => [type, type]));

/** Everything here works on the signed-in partner's own profile and jobs. */
@ApiTags('Delivery')
@ApiBearerAuth()
@RequirePermission('delivery:work')
@Controller('delivery')
export class DeliveryController {
  constructor(
    private readonly partners: DeliveryPartnersService,
    private readonly jobs: DeliveryJobsService,
  ) {}

  @Get('profile')
  @Frequent()
  @ApiOperation({ summary: 'Your application, and whether you are online' })
  @ApiContract({ response: ownDeliveryPartnerSchema })
  getProfile(@Auth() { user }: Principal) {
    return this.partners.get(user.id);
  }

  @Put('profile')
  @ApiOperation({ summary: 'Change your vehicle, before you apply' })
  @ApiContract({ body: deliveryPartnerSchema, response: ownDeliveryPartnerSchema })
  updateProfile(
    @Auth() { user }: Principal,
    @ValidBody(deliveryPartnerSchema) input: DeliveryPartnerInput,
  ) {
    return this.partners.update(user.id, input);
  }

  @Put('documents/:type')
  @ApiOperation({ summary: 'Supply or replace a document, before you apply' })
  @ApiContract({ body: attachDocumentSchema, response: ownDeliveryPartnerSchema })
  setDocument(
    @Auth() { user }: Principal,
    @Param('type', new ParseEnumPipe(documentTypes)) type: DeliveryDocumentType,
    @ValidBody(attachDocumentSchema) input: AttachDocumentInput,
  ) {
    return this.partners.setDocument(user.id, type, input);
  }

  @Post('submit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send your application for approval' })
  @ApiContract({ response: ownDeliveryPartnerSchema })
  submit(@Auth() { user }: Principal) {
    return this.partners.submit(user.id);
  }

  @Patch('availability')
  @ApiOperation({ summary: 'Go online or offline. Offers also need a recent location' })
  @ApiContract({ body: availabilitySchema, response: ownDeliveryPartnerSchema })
  setAvailability(
    @Auth() { user }: Principal,
    @ValidBody(availabilitySchema) { isOnline }: AvailabilityInput,
  ) {
    return this.partners.setAvailability(user.id, isOnline);
  }

  @Post('location')
  @Frequent()
  @HttpCode(204)
  @ApiOperation({ summary: 'Report where you are. Ignored while offline without a job' })
  @ApiContract({ body: riderLocationInputSchema })
  locate(
    @Auth() { user }: Principal,
    @ValidBody(riderLocationInputSchema) point: RiderLocationInput,
  ) {
    return this.jobs.locate(user.id, point);
  }

  @Get('jobs')
  @Frequent()
  @ApiOperation({ summary: 'The job you are offered or doing. There is one at a time' })
  @ApiContract({ response: currentJobSchema })
  currentJob(@Auth() { user }: Principal) {
    return this.jobs.current(user.id);
  }

  @Post('jobs/:id/accept')
  @HttpCode(200)
  @ApiOperation({ summary: 'Take the job you are offered, in time' })
  @ApiContract({ response: currentJobSchema })
  accept(@Auth() { user }: Principal, @Id() id: string) {
    return this.jobs.accept(user.id, id);
  }

  @Post('jobs/:id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Turn down an offer, or give up a job before collecting it' })
  @ApiContract({ response: currentJobSchema })
  reject(@Auth() { user }: Principal, @Id() id: string) {
    return this.jobs.reject(user.id, id);
  }

  @Post('jobs/:id/pickup')
  @HttpCode(200)
  @ApiOperation({ summary: 'You have the food. It must be marked as ready' })
  @ApiContract({ response: currentJobSchema })
  pickUp(@Auth() { user }: Principal, @Id() id: string) {
    return this.jobs.pickUp(user.id, id);
  }

  @Post('jobs/:id/complete')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hand over, with the code the customer sees' })
  @ApiContract({ body: completeDeliverySchema, response: currentJobSchema })
  complete(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(completeDeliverySchema) { code }: CompleteDeliveryInput,
  ) {
    return this.jobs.complete(user.id, id, code);
  }

  @Post('jobs/:id/fail')
  @HttpCode(200)
  @ApiOperation({ summary: 'Say why a collected order cannot be handed over' })
  @ApiContract({ body: failDeliverySchema, response: currentJobSchema })
  fail(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(failDeliverySchema) { reason }: FailDeliveryInput,
  ) {
    return this.jobs.fail(user.id, id, reason);
  }

  @Get('history')
  @ApiOperation({ summary: 'Your finished jobs, the latest first' })
  @ApiContract({ query: deliveryHistoryQuerySchema, response: deliveryHistorySchema })
  history(
    @Auth() { user }: Principal,
    @ValidQuery(deliveryHistoryQuerySchema) query: DeliveryHistoryQuery,
  ) {
    return this.jobs.history(user.id, query);
  }

  @Get('earnings')
  @ApiOperation({ summary: 'What you earned today, this week and in all, and the cash you took' })
  @ApiContract({ response: earningsSchema })
  earnings(@Auth() { user }: Principal) {
    return this.jobs.earnings(user.id);
  }
}

/** Apart from the rest because it needs only an account: it is how someone becomes a partner. */
@ApiTags('Delivery')
@ApiBearerAuth()
@Controller('delivery/onboarding')
export class DeliveryOnboardingController {
  constructor(private readonly partners: DeliveryPartnersService) {}

  @Post()
  @ApiOperation({ summary: 'Start an application to deliver for Tastora' })
  @ApiContract({ body: deliveryPartnerSchema, response: ownDeliveryPartnerSchema })
  create(
    @Auth() { user }: Principal,
    @ValidBody(deliveryPartnerSchema) input: DeliveryPartnerInput,
  ) {
    return this.partners.create(user.id, input);
  }
}

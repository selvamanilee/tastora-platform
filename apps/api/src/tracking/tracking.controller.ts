import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { trackingSchema } from '@tastora/schemas';
import { Auth, type Principal } from '../auth/access.decorators';
import { Frequent } from '../common/frequent';
import { ApiContract } from '../common/zod';
import { TrackingService } from './tracking.service';

@ApiTags('Orders')
@ApiBearerAuth()
@Controller('orders')
export class TrackingController {
  constructor(private readonly tracking: TrackingService) {}

  @Get(':id/tracking')
  @Frequent()
  @ApiOperation({
    summary: 'Who brings your order, and where they are',
    description:
      'The location, phone number and delivery code are there only between collecting and handing over.',
  })
  @ApiContract({ response: trackingSchema })
  get(@Auth() { user }: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.tracking.get(user.id, id);
  }
}

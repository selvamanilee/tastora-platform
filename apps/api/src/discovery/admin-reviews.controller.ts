import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AdminReviewListQuery,
  adminReviewListQuerySchema,
  adminReviewPageSchema,
  adminReviewSchema,
  type ReasonInput,
  reasonSchema,
} from '@tastora/schemas';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { AdminReviewsService } from './admin-reviews.service';

@ApiTags('Admin: reviews')
@ApiBearerAuth()
@RequirePermission('reviews:moderate')
@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(private readonly reviews: AdminReviewsService) {}

  @Get()
  @ApiOperation({ summary: 'Search reviews by words, restaurant or author' })
  @ApiContract({ query: adminReviewListQuerySchema, response: adminReviewPageSchema })
  list(@ValidQuery(adminReviewListQuerySchema) query: AdminReviewListQuery) {
    return this.reviews.list(query);
  }

  @Post(':id/hide')
  @HttpCode(200)
  @ApiOperation({ summary: 'Take a review off the restaurant’s page. Its author sees why' })
  @ApiContract({ body: reasonSchema, response: adminReviewSchema })
  hide(
    @Auth() { user }: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @ValidBody(reasonSchema) { reason }: ReasonInput,
  ) {
    return this.reviews.setHidden(user.id, id, reason);
  }

  @Post(':id/show')
  @HttpCode(200)
  @ApiOperation({ summary: 'Put a hidden review back' })
  @ApiContract({ response: adminReviewSchema })
  show(@Auth() { user }: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.reviews.setHidden(user.id, id, null);
  }
}

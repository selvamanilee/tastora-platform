import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  type AdminRestaurantListQuery,
  adminRestaurantListQuerySchema,
  adminRestaurantPageSchema,
  adminRestaurantSchema,
  documentLinkSchema,
  type ReasonInput,
  reasonSchema,
  type ReviewDocumentInput,
  reviewDocumentSchema,
} from '@tastora/schemas';
import { RESTAURANT_STATUSES } from '@tastora/types';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { AdminRestaurantsService } from './admin.service';

const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('Admin: restaurants')
@ApiBearerAuth()
@RequirePermission('restaurants:review')
@Controller('admin/restaurants')
export class AdminRestaurantsController {
  constructor(private readonly restaurants: AdminRestaurantsService) {}

  @Get()
  @RequirePermission('restaurants:read')
  @ApiOperation({ summary: 'Search restaurants by name, FSSAI number or owner' })
  @ApiQuery({ name: 'status', required: false, enum: RESTAURANT_STATUSES })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number })
  @ApiContract({ response: adminRestaurantPageSchema })
  list(@ValidQuery(adminRestaurantListQuerySchema) query: AdminRestaurantListQuery) {
    return this.restaurants.list(query);
  }

  @Get(':id')
  @RequirePermission('restaurants:read')
  @ApiOperation({ summary: 'Everything about one restaurant' })
  @ApiContract({ response: adminRestaurantSchema })
  get(@Id() id: string) {
    return this.restaurants.get(id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve a restaurant in review. It becomes public at once' })
  @ApiContract({ response: adminRestaurantSchema })
  approve(@Auth() { user }: Principal, @Id() id: string) {
    return this.restaurants.decide(user.id, id, 'approve');
  }

  @Post(':id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send a restaurant in review back to its owner' })
  @ApiContract({ body: reasonSchema, response: adminRestaurantSchema })
  reject(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(reasonSchema) { reason }: ReasonInput,
  ) {
    return this.restaurants.decide(user.id, id, 'reject', reason);
  }

  @Post(':id/suspend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Hide an approved restaurant from customers' })
  @ApiContract({ body: reasonSchema, response: adminRestaurantSchema })
  suspend(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(reasonSchema) { reason }: ReasonInput,
  ) {
    return this.restaurants.decide(user.id, id, 'suspend', reason);
  }

  @Post(':id/reinstate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Show a suspended restaurant again' })
  @ApiContract({ response: adminRestaurantSchema })
  reinstate(@Auth() { user }: Principal, @Id() id: string) {
    return this.restaurants.decide(user.id, id, 'reinstate');
  }

  @Put(':id/documents/:documentId/review')
  @ApiOperation({ summary: 'Verify a document, or say what is wrong with it' })
  @ApiContract({ body: reviewDocumentSchema, response: adminRestaurantSchema })
  reviewDocument(
    @Auth() { user }: Principal,
    @Id() id: string,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @ValidBody(reviewDocumentSchema) review: ReviewDocumentInput,
  ) {
    return this.restaurants.reviewDocument(user.id, id, documentId, review);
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
    return this.restaurants.openDocument(user.id, id, documentId);
  }
}

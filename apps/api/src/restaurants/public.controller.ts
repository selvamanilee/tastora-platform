import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  menuResponseSchema,
  type PublicMenuQuery,
  publicMenuQuerySchema,
  type PublicRestaurantListQuery,
  publicRestaurantListQuerySchema,
  publicRestaurantPageSchema,
  publicRestaurantSchema,
} from '@tastora/schemas';
import { Public } from '../auth/access.decorators';
import { ApiContract, ValidQuery } from '../common/zod';
import { PublicRestaurantsService } from './public.service';

@ApiTags('Restaurants')
@Public()
@Controller('restaurants')
export class PublicRestaurantsController {
  constructor(private readonly restaurants: PublicRestaurantsService) {}

  @Get()
  @ApiOperation({ summary: 'Approved restaurants' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number })
  @ApiContract({ response: publicRestaurantPageSchema })
  list(@ValidQuery(publicRestaurantListQuerySchema) query: PublicRestaurantListQuery) {
    return this.restaurants.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One approved restaurant, by id or slug' })
  @ApiContract({ response: publicRestaurantSchema })
  get(@Param('id') id: string) {
    return this.restaurants.get(id);
  }

  @Get(':id/menu')
  @ApiOperation({ summary: 'Its menu. Name a branch to include what is sold out there' })
  @ApiQuery({ name: 'branchId', required: false })
  @ApiContract({ response: menuResponseSchema })
  menu(@Param('id') id: string, @ValidQuery(publicMenuQuerySchema) { branchId }: PublicMenuQuery) {
    return this.restaurants.menu(id, branchId);
  }
}

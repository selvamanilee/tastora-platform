import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type LocationQuery,
  locationQuerySchema,
  menuResponseSchema,
  type PublicMenuQuery,
  publicMenuQuerySchema,
  publicRestaurantPageSchema,
  publicRestaurantSchema,
  type RestaurantListQuery,
  restaurantListQuerySchema,
} from '@tastora/schemas';
import { Public } from '../auth/access.decorators';
import { ApiContract, ValidQuery } from '../common/zod';
import { Frequent } from '../common/frequent';
import { PublicRestaurantsService } from './public-restaurants.service';

@ApiTags('Discovery')
@Public()
@Frequent()
@Controller('restaurants')
export class PublicRestaurantsController {
  constructor(private readonly restaurants: PublicRestaurantsService) {}

  @Get()
  @ApiOperation({ summary: 'Approved restaurants. With a location, only those that deliver there' })
  @ApiContract({ query: restaurantListQuerySchema, response: publicRestaurantPageSchema })
  list(@ValidQuery(restaurantListQuerySchema) query: RestaurantListQuery) {
    return this.restaurants.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One approved restaurant, by id or slug, wherever it delivers' })
  @ApiContract({ query: locationQuerySchema, response: publicRestaurantSchema })
  get(@Param('id') id: string, @ValidQuery(locationQuerySchema) location: LocationQuery) {
    return this.restaurants.get(id, location);
  }

  @Get(':id/menu')
  @ApiOperation({ summary: 'Its menu. Name a branch to include what is sold out there' })
  @ApiContract({ query: publicMenuQuerySchema, response: menuResponseSchema })
  menu(@Param('id') id: string, @ValidQuery(publicMenuQuerySchema) { branchId }: PublicMenuQuery) {
    return this.restaurants.menu(id, branchId);
  }
}

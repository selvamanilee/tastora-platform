import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  dishPageSchema,
  type DishSearchQuery,
  dishSearchQuerySchema,
  type NearestPlaceQuery,
  nearestPlaceQuerySchema,
  placeListSchema,
  placeSchema,
  type PlaceSearchQuery,
  placeSearchQuerySchema,
  type SuggestionsQuery,
  suggestionsQuerySchema,
  suggestionsSchema,
} from '@tastora/schemas';
import { Public } from '../auth/access.decorators';
import { ApiContract, ValidQuery } from '../common/zod';
import { Frequent } from '../common/frequent';
import { PlacesService } from './places.service';
import { SearchService } from './search.service';

@ApiTags('Discovery')
@Public()
@Frequent()
@Controller()
export class SearchController {
  constructor(
    private readonly search: SearchService,
    private readonly places: PlacesService,
  ) {}

  @Get('search/suggestions')
  @ApiOperation({ summary: 'Cuisines, restaurants and dishes to offer while someone types' })
  @ApiContract({ query: suggestionsQuerySchema, response: suggestionsSchema })
  suggest(@ValidQuery(suggestionsQuerySchema) query: SuggestionsQuery) {
    return this.search.suggest(query);
  }

  @Get('search/dishes')
  @ApiOperation({ summary: 'Available dishes, with the restaurant that serves each' })
  @ApiContract({ query: dishSearchQuerySchema, response: dishPageSchema })
  dishes(@ValidQuery(dishSearchQuerySchema) query: DishSearchQuery) {
    return this.search.dishes(query);
  }

  @Get('places')
  @ApiOperation({ summary: 'Areas by name, or by the start of a PIN code' })
  @ApiContract({ query: placeSearchQuerySchema, response: placeListSchema })
  findPlaces(@ValidQuery(placeSearchQuerySchema) { search }: PlaceSearchQuery) {
    return this.places.search(search);
  }

  @Get('places/nearest')
  @ApiOperation({ summary: 'The area that best names a position' })
  @ApiContract({ query: nearestPlaceQuerySchema, response: placeSchema })
  nearestPlace(@ValidQuery(nearestPlaceQuerySchema) point: NearestPlaceQuery) {
    return this.places.nearest(point);
  }
}

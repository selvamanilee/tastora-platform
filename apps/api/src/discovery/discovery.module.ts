import { Module } from '@nestjs/common';
import { CustomerController } from './customer.controller';
import { FavouritesService } from './favourites.service';
import { PlacesService } from './places.service';
import { PublicRestaurantsController } from './public-restaurants.controller';
import { PublicRestaurantsService } from './public-restaurants.service';
import { ReviewsService } from './reviews.service';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({
  controllers: [PublicRestaurantsController, SearchController, CustomerController],
  providers: [
    PublicRestaurantsService,
    SearchService,
    PlacesService,
    ReviewsService,
    FavouritesService,
  ],
})
export class DiscoveryModule {}

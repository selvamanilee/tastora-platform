import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type LocationQuery,
  locationQuerySchema,
  ownReviewSchema,
  publicRestaurantListSchema,
  type ReviewInput,
  type ReviewPageQuery,
  reviewPageQuerySchema,
  reviewPageSchema,
  reviewSchema,
} from '@tastora/schemas';
import { Auth, type Principal, Public } from '../auth/access.decorators';
import { ApiContract, ValidBody, ValidQuery } from '../common/zod';
import { Frequent } from '../common/frequent';
import { FavouritesService } from './favourites.service';
import { ReviewsService } from './reviews.service';

const RestaurantId = () => Param('id', ParseUUIDPipe);

/** What customers say and keep. Everyone signed in is a customer, and reaches only their own. */
@ApiTags('Reviews and favourites')
@ApiBearerAuth()
@Controller()
export class CustomerController {
  constructor(
    private readonly reviews: ReviewsService,
    private readonly favourites: FavouritesService,
  ) {}

  @Get('restaurants/:id/reviews')
  @Public()
  @Frequent()
  @ApiOperation({ summary: 'Reviews of a restaurant, the latest first' })
  @ApiContract({ query: reviewPageQuerySchema, response: reviewPageSchema })
  listReviews(
    @RestaurantId() id: string,
    @ValidQuery(reviewPageQuerySchema) query: ReviewPageQuery,
  ) {
    return this.reviews.list(id, query);
  }

  @Get('restaurants/:id/my-review')
  @ApiOperation({ summary: 'Your review of a restaurant, if you wrote one' })
  @ApiContract({ response: ownReviewSchema })
  getOwnReview(@Auth() { user }: Principal, @RestaurantId() id: string) {
    return this.reviews.getOwn(user.id, id);
  }

  @Put('restaurants/:id/my-review')
  @ApiOperation({ summary: 'Write or replace your review. Needs a verified phone number' })
  @ApiContract({ body: reviewSchema, response: ownReviewSchema })
  saveReview(
    @Auth() { user }: Principal,
    @RestaurantId() id: string,
    @ValidBody(reviewSchema) input: ReviewInput,
  ) {
    return this.reviews.save(user, id, input);
  }

  @Delete('restaurants/:id/my-review')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove your review' })
  removeReview(@Auth() { user }: Principal, @RestaurantId() id: string) {
    return this.reviews.remove(user.id, id);
  }

  @Get('favourites')
  @ApiOperation({ summary: 'Your favourite restaurants, the latest first' })
  @ApiContract({ query: locationQuerySchema, response: publicRestaurantListSchema })
  listFavourites(
    @Auth() { user }: Principal,
    @ValidQuery(locationQuerySchema) location: LocationQuery,
  ) {
    return this.favourites.list(user.id, location);
  }

  @Put('favourites/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Add a restaurant to your favourites' })
  addFavourite(@Auth() { user }: Principal, @RestaurantId() id: string) {
    return this.favourites.add(user.id, id);
  }

  @Delete('favourites/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a restaurant from your favourites' })
  removeFavourite(@Auth() { user }: Principal, @RestaurantId() id: string) {
    return this.favourites.remove(user.id, id);
  }
}

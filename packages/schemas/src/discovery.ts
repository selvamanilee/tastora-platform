import {
  DISH_SORTS,
  type DishResult,
  FOOD_TYPES,
  type OwnReview,
  type Page,
  type Place,
  type PublicRestaurant,
  type PublicRestaurantSummary,
  type Rating,
  RESTAURANT_SORTS,
  type Review,
  type SearchSuggestions,
} from '@tastora/types';
import { z } from 'zod';
import { nullableText, optionalText, pageOf } from './fields';
import { cuisineSchema } from './platform';
import { branchAddressFields, menuItemResponseSchema } from './restaurant';

// --- Requests ---

// Rough bounds of India, as for branches.
const locationFields = {
  latitude: z.coerce.number().min(6).max(38).optional(),
  longitude: z.coerce.number().min(68).max(98).optional(),
};
const bothOrNeither = (query: { latitude?: number; longitude?: number }) =>
  (query.latitude === undefined) === (query.longitude === undefined);
const BOTH = 'Send latitude and longitude together.';

const pageFields = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
};

/** In a query, `true` switches a filter on. Leaving it out keeps it off. */
const flag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

/** The shortest text worth searching for. */
export const MIN_SEARCH_LENGTH = 2;
const searchText = z.string().trim().min(MIN_SEARCH_LENGTH, 'Type at least 2 letters.').max(60);

export const locationQuerySchema = z.strictObject(locationFields).refine(bothOrNeither, BOTH);

export const restaurantListQuerySchema = z
  .strictObject({
    ...locationFields,
    search: searchText.optional(),
    /** The cuisine's slug. */
    cuisine: z.string().max(80).optional(),
    openNow: flag,
    pureVeg: flag,
    minRating: z.coerce.number().min(1).max(5).optional(),
    sort: z.enum(RESTAURANT_SORTS).default('nearest'),
    ...pageFields,
  })
  .refine(bothOrNeither, BOTH);

export const dishSearchQuerySchema = z
  .strictObject({
    ...locationFields,
    search: searchText,
    openNow: flag,
    vegOnly: flag,
    sort: z.enum(DISH_SORTS).default('relevance'),
    ...pageFields,
  })
  .refine(bothOrNeither, BOTH);

export const suggestionsQuerySchema = z
  .strictObject({ ...locationFields, search: searchText })
  .refine(bothOrNeither, BOTH);

export const placeSearchQuerySchema = z.strictObject({ search: searchText });
export const nearestPlaceQuerySchema = z.strictObject({
  latitude: locationFields.latitude.unwrap(),
  longitude: locationFields.longitude.unwrap(),
});

export const reviewPageQuerySchema = z.strictObject(pageFields);
export const reviewSchema = z.strictObject({
  rating: z.number('Choose a rating.').int().min(1, 'Choose a rating.').max(5),
  comment: optionalText(1000),
});

export type LocationQuery = z.output<typeof locationQuerySchema>;
export type RestaurantListQuery = z.output<typeof restaurantListQuerySchema>;
export type DishSearchQuery = z.output<typeof dishSearchQuerySchema>;
export type SuggestionsQuery = z.output<typeof suggestionsQuerySchema>;
export type PlaceSearchQuery = z.output<typeof placeSearchQuerySchema>;
export type NearestPlaceQuery = z.output<typeof nearestPlaceQuerySchema>;
export type ReviewPageQuery = z.output<typeof reviewPageQuerySchema>;
export type ReviewInput = z.output<typeof reviewSchema>;

// --- Responses ---

const ratingSchema = z.object({
  average: z.number().nullable(),
  count: z.number(),
}) satisfies z.ZodType<Rating>;

const serviceFields = {
  branchId: z.uuid(),
  isOpen: z.boolean(),
  delivers: z.boolean().nullable(),
  distanceMeters: z.number().nullable(),
};

const publicSummarySchema = z.object({
  ...serviceFields,
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  coverImageId: nullableText,
  cuisines: z.array(cuisineSchema),
  rating: ratingSchema,
  typicalPricePaise: z.number().nullable(),
  isPureVeg: z.boolean(),
}) satisfies z.ZodType<PublicRestaurantSummary>;

export const publicRestaurantListSchema = z.array(publicSummarySchema);
export const publicRestaurantPageSchema = pageOf(publicSummarySchema) satisfies z.ZodType<
  Page<PublicRestaurantSummary>
>;
export const publicRestaurantSchema = publicSummarySchema.extend({
  fssaiNumber: z.string(),
  branches: z.array(z.object({ ...branchAddressFields, isOpen: z.boolean() })),
}) satisfies z.ZodType<PublicRestaurant>;

export const dishPageSchema = pageOf(
  z.object({
    item: menuItemResponseSchema,
    restaurant: z.object({
      ...serviceFields,
      name: z.string(),
      slug: z.string(),
      rating: ratingSchema,
    }),
  }),
) satisfies z.ZodType<Page<DishResult>>;

export const suggestionsSchema = z.object({
  cuisines: z.array(cuisineSchema),
  restaurants: z.array(z.object({ name: z.string(), slug: z.string() })),
  dishes: z.array(z.object({ name: z.string(), foodType: z.enum(FOOD_TYPES) })),
}) satisfies z.ZodType<SearchSuggestions>;

export const placeSchema = z.object({
  name: z.string(),
  pincode: z.string(),
  district: z.string(),
  state: z.string(),
  latitude: z.number(),
  longitude: z.number(),
}) satisfies z.ZodType<Place>;
export const placeListSchema = z.array(placeSchema);

const reviewResponseSchema = z.object({
  id: z.uuid(),
  rating: z.number(),
  comment: z.string(),
  authorName: nullableText,
  updatedAt: z.string(),
}) satisfies z.ZodType<Review>;
export const reviewPageSchema = pageOf(reviewResponseSchema) satisfies z.ZodType<Page<Review>>;
export const ownReviewSchema = z.object({
  review: reviewResponseSchema.nullable(),
  hiddenReason: nullableText,
  canReview: z.boolean(),
}) satisfies z.ZodType<OwnReview>;

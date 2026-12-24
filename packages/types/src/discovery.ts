import type { Cuisine } from './catalog';
import type { BranchAddress, FoodType, MenuItem, OpeningInterval } from './restaurant';

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

/** A named area people can choose as their location. */
export interface Place extends GeoPoint {
  name: string;
  pincode: string;
  district: string;
  state: string;
}

export const RESTAURANT_SORTS = ['nearest', 'rating', 'price_low', 'price_high'] as const;
export type RestaurantSort = (typeof RESTAURANT_SORTS)[number];

export const DISH_SORTS = ['relevance', 'price_low', 'price_high'] as const;
export type DishSort = (typeof DISH_SORTS)[number];

export interface Rating {
  /** Null until someone has reviewed it. */
  average: number | null;
  count: number;
}

/** How a restaurant serves one location, through its most suitable branch. */
export interface Service {
  /** The open branch nearest to the location, or the nearest one if all are closed. */
  branchId: string;
  isOpen: boolean;
  /** Both are null when the request named no location. */
  delivers: boolean | null;
  distanceMeters: number | null;
}

export interface PublicRestaurantSummary extends Service {
  id: string;
  name: string;
  slug: string;
  description: string;
  coverImageId: string | null;
  cuisines: Cuisine[];
  rating: Rating;
  /** The middle price on its menu. */
  typicalPricePaise: number | null;
  /** Nothing on the menu contains meat or egg. */
  isPureVeg: boolean;
}

export interface PublicBranch extends BranchAddress {
  id: string;
  hours: OpeningInterval[];
  holidays: string[];
  /** Within its hours and accepting orders right now. */
  isOpen: boolean;
}

export interface PublicRestaurant extends PublicRestaurantSummary {
  /** Must be shown wherever the restaurant's food is sold. */
  fssaiNumber: string;
  branches: PublicBranch[];
}

/** An available dish, and the restaurant that serves it. */
export interface DishResult {
  item: MenuItem;
  restaurant: Service & { name: string; slug: string; rating: Rating };
}

export interface SearchSuggestions {
  cuisines: Cuisine[];
  restaurants: { name: string; slug: string }[];
  /** Names of dishes, without repeats. */
  dishes: { name: string; foodType: FoodType }[];
}

export interface Review {
  id: string;
  rating: number;
  comment: string;
  /** First name only. Null when the person has given none. */
  authorName: string | null;
  updatedAt: string;
}

export interface OwnReview {
  review: Review | null;
  /** Why staff took it off the restaurant's page. Null while it is public. */
  hiddenReason: string | null;
  /** Needs an order from there that was delivered. */
  canReview: boolean;
}

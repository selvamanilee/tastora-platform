import type { OnlineCheckout, OrderPayment } from './payments';
import type { OrderEvent } from './orders';
import type { FoodType } from './restaurant';

/** Something that stops a cart from being ordered. `message` is ready to show. */
export const ORDER_PROBLEMS = [
  'CART_EMPTY',
  'RESTAURANT_UNAVAILABLE',
  'RESTAURANT_CLOSED',
  'ITEMS_UNAVAILABLE',
  'ORDER_TOO_LARGE',
  'OUT_OF_RANGE',
] as const;
export type OrderProblemCode = (typeof ORDER_PROBLEMS)[number];
export interface OrderProblem {
  code: OrderProblemCode;
  message: string;
}

export const LINE_PROBLEMS = ['sold_out', 'options_changed'] as const;
export type LineProblem = (typeof LINE_PROBLEMS)[number];

export interface CartLine {
  id: string;
  foodItemId: string;
  name: string;
  foodType: FoodType;
  imageId: string | null;
  variantName: string | null;
  addonNames: string[];
  quantity: number;
  /** With the variant and add-ons, at today's prices. */
  unitPricePaise: number;
  totalPaise: number;
  problem: LineProblem | null;
}

/** Everything in it is from one branch. */
export interface Cart {
  restaurant: { id: string; name: string; slug: string };
  branch: { id: string; name: string };
  lines: CartLine[];
  itemCount: number;
  /** Food only, without what cannot be ordered. */
  subtotalPaise: number;
  couponCode: string | null;
  problems: OrderProblem[];
}

export interface CurrentCart {
  /** Null when there is nothing in it. */
  cart: Cart | null;
}

export interface AddressFields {
  label: string;
  /** Flat, house or building. */
  unit: string;
  street: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
}

export interface Address extends AddressFields {
  id: string;
  latitude: number;
  longitude: number;
}

/** What Tastora charges. Rates are in basis points: 500 is 5%. */
export interface Charges {
  deliveryBasePaise: number;
  /** Covered by the base fee. */
  deliveryIncludedMeters: number;
  /** For each kilometre started after that. */
  deliveryPerKmPaise: number;
  platformFeePaise: number;
  /** On food, after any discount, and on packaging. */
  foodTaxBasisPoints: number;
  /** On the delivery and platform fees. */
  serviceTaxBasisPoints: number;
}

export interface Bill {
  subtotalPaise: number;
  discountPaise: number;
  packagingFeePaise: number;
  deliveryFeePaise: number;
  platformFeePaise: number;
  foodTaxPaise: number;
  serviceTaxPaise: number;
  totalPaise: number;
}

export interface Quote {
  /** Null when this address cannot be served. */
  bill: Bill | null;
  distanceMeters: number;
  /** `problem` says why the coupon gives no discount. */
  coupon: { code: string; problem: string | null } | null;
  problems: OrderProblem[];
}

export const ORDER_STATUSES = [
  'awaiting_payment',
  'placed',
  'accepted',
  'preparing',
  'ready',
  /** With the delivery partner. */
  'picked_up',
  'delivered',
  /** Collected, but it could not be handed over. */
  'undelivered',
  /** It was not paid in time. */
  'payment_failed',
  /** The restaurant said no, or did not answer. */
  'rejected',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface OrderLine {
  name: string;
  foodType: FoodType;
  variantName: string | null;
  addonNames: string[];
  quantity: number;
  totalPaise: number;
}

/** As it was when it was placed. Later changes to the menu or address do not touch it. */
export interface Order {
  id: string;
  /** Eight digits, for people. */
  number: number;
  status: OrderStatus;
  createdAt: string;
  restaurantName: string;
  branchName: string;
  contactName: string | null;
  contactPhone: string;
  address: Omit<AddressFields, 'label'>;
  instructions: string;
  lines: OrderLine[];
  couponCode: string | null;
  bill: Bill;
  payment: OrderPayment;
  /** Every status so far, the first one first. */
  timeline: OrderEvent[];
  /** When Tastora stops waiting for the restaurant's answer. Null unless it is waiting. */
  answerBy: string | null;
  /** When the kitchen expects to be done. Null until it accepts. */
  readyBy: string | null;
  canCancel: boolean;
}

export interface PaymentStart {
  order: Order;
  /** Null when there is nothing to pay online: the order is placed. */
  checkout: OnlineCheckout | null;
}

export const COUPON_KINDS = ['percent', 'amount'] as const;
export type CouponKind = (typeof COUPON_KINDS)[number];

export interface Coupon {
  id: string;
  code: string;
  kind: CouponKind;
  /** A percentage, or an amount in paise. */
  value: number;
  maxDiscountPaise: number | null;
  minSubtotalPaise: number;
  startsAt: string;
  endsAt: string | null;
  totalLimit: number | null;
  perCustomerLimit: number | null;
  isActive: boolean;
  /** Orders that use it, including those still waiting for payment. */
  usedCount: number;
}

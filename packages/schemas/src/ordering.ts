import {
  type Address,
  type Bill,
  type Charges,
  type Coupon,
  COUPON_KINDS,
  type CurrentCart,
  FOOD_TYPES,
  LINE_PROBLEMS,
  type Order,
  ORDER_ACTORS,
  ORDER_PROBLEMS,
  ORDER_STATUSES,
  ORDER_STOP_REASONS,
  type OrderEvent,
  type Cart,
  type PaymentStart,
  type Quote,
} from '@tastora/types';
import { z } from 'zod';
import { nullableText, optionalText, pageFields, pageOf, searchField, text } from './fields';
import { onlineCheckoutSchema, orderPaymentSchema } from './payments';
import { branchSchema } from './restaurant';

export const MAX_LINE_QUANTITY = 20;

// --- Requests ---

const quantity = z
  .number()
  .int()
  .min(1, 'Order at least one.')
  .max(MAX_LINE_QUANTITY, `Order up to ${MAX_LINE_QUANTITY} of a dish.`);

/** Says what was chosen. Prices are not accepted: the API looks them up. */
export const addCartItemSchema = z.strictObject({
  branchId: z.uuid(),
  foodItemId: z.uuid(),
  variantId: z.uuid().nullable().default(null),
  addonIds: z
    .array(z.uuid())
    .max(30)
    .default([])
    .transform((ids) => [...new Set(ids)]),
  quantity: quantity.default(1),
  /** Empties a cart from another branch first. Without it, that is refused. */
  replace: z.boolean().default(false),
});
export const updateCartItemSchema = z.strictObject({ quantity });

const couponCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{3,20}$/, 'Use 3 to 20 letters and numbers.');
export const applyCouponSchema = z.strictObject({ code: couponCode });

const { city, state, pincode, latitude, longitude } = branchSchema.shape;
export const addressSchema = z.strictObject({
  label: text(30, 'Give it a name, such as Home.'),
  unit: text(100, 'Enter the flat, house or building.'),
  street: text(200, 'Enter the street and area.'),
  landmark: optionalText(100),
  city,
  state,
  pincode,
  latitude,
  longitude,
});

export const quoteSchema = z.strictObject({ addressId: z.uuid('Choose an address.') });
export const checkoutSchema = quoteSchema.extend({
  /** Made once for each order the customer means to place, and sent again when retrying. */
  idempotencyKey: z.uuid(),
  instructions: optionalText(250),
  /** What the customer saw. The order is refused if the API works out anything else. */
  expectedTotalPaise: z.number().int().min(0),
});

const fee = z
  .number('Enter an amount, or 0.')
  .int()
  .min(0, 'Enter an amount, or 0.')
  .max(100_000, 'Charge up to ₹1,000.');
const basisPoints = z
  .number('Enter a percentage.')
  .int('Use up to two decimals.')
  .min(0, 'Enter a percentage.')
  .max(5000, 'Enter up to 50%.');

export const chargesSchema = z.strictObject({
  deliveryBasePaise: fee,
  deliveryIncludedMeters: z
    .number('Enter a distance.')
    .int()
    .min(0, 'Enter a distance.')
    .max(20_000, 'Include up to 20 km.'),
  deliveryPerKmPaise: fee,
  platformFeePaise: fee,
  foodTaxBasisPoints: basisPoints,
  serviceTaxBasisPoints: basisPoints,
}) satisfies z.ZodType<Charges>;

const limit = z
  .number('Enter a whole number.')
  .int('Enter a whole number.')
  .min(1, 'Enter at least 1.')
  .max(10_000_000, 'Enter a smaller number.');
const couponAmount = z.number('Enter an amount.').int().max(10_000_000, 'Enter up to ₹1,00,000.');
export const createCouponSchema = z
  .strictObject({
    code: couponCode,
    kind: z.enum(COUPON_KINDS),
    /** A percentage, or an amount in paise. */
    value: couponAmount.int('Enter a whole number.').min(1, 'Enter the discount.'),
    maxDiscountPaise: couponAmount.min(100, 'Enter at least ₹1.').nullable().default(null),
    minSubtotalPaise: couponAmount.min(0, 'Enter an amount.').default(0),
    startsAt: z.iso.datetime('Choose a start.'),
    endsAt: z.iso.datetime('Choose an end.').nullable().default(null),
    totalLimit: limit.nullable().default(null),
    perCustomerLimit: limit.nullable().default(1),
  })
  .superRefine(({ kind, value, maxDiscountPaise, startsAt, endsAt }, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    if (kind === 'percent' && value > 100) issue('value', 'Enter up to 100%.');
    if (kind === 'amount' && maxDiscountPaise !== null) {
      issue('maxDiscountPaise', 'Only a percentage needs a limit.');
    }
    if (endsAt && new Date(endsAt) <= new Date(startsAt)) issue('endsAt', 'End after the start.');
  });
export const couponListQuerySchema = z.strictObject({
  search: searchField,
  isActive: z.enum(['true', 'false']).optional(),
  ...pageFields,
});
export const updateCouponSchema = z.strictObject({ isActive: z.boolean() });

export type AddCartItemInput = z.output<typeof addCartItemSchema>;
export type UpdateCartItemInput = z.output<typeof updateCartItemSchema>;
export type ApplyCouponInput = z.output<typeof applyCouponSchema>;
export type AddressInput = z.output<typeof addressSchema>;
export type QuoteInput = z.output<typeof quoteSchema>;
export type CheckoutInput = z.output<typeof checkoutSchema>;
export type ChargesInput = z.output<typeof chargesSchema>;
export type CreateCouponInput = z.output<typeof createCouponSchema>;
export type CouponListQuery = z.output<typeof couponListQuerySchema>;
export type UpdateCouponInput = z.output<typeof updateCouponSchema>;

// --- Responses ---

const problemsSchema = z.array(z.object({ code: z.enum(ORDER_PROBLEMS), message: z.string() }));
export const cartProblemsSchema = z.object({ problems: problemsSchema });

export const lineFields = {
  name: z.string(),
  foodType: z.enum(FOOD_TYPES),
  variantName: nullableText,
  addonNames: z.array(z.string()),
  quantity: z.number(),
  totalPaise: z.number(),
};

export const cartSchema = z.object({
  restaurant: z.object({ id: z.uuid(), name: z.string(), slug: z.string() }),
  branch: z.object({ id: z.uuid(), name: z.string() }),
  lines: z.array(
    z.object({
      ...lineFields,
      id: z.uuid(),
      foodItemId: z.uuid(),
      imageId: nullableText,
      unitPricePaise: z.number(),
      problem: z.enum(LINE_PROBLEMS).nullable(),
    }),
  ),
  itemCount: z.number(),
  subtotalPaise: z.number(),
  couponCode: nullableText,
  problems: problemsSchema,
}) satisfies z.ZodType<Cart>;
export const currentCartSchema = z.object({
  cart: cartSchema.nullable(),
}) satisfies z.ZodType<CurrentCart>;

const addressFields = {
  unit: z.string(),
  street: z.string(),
  landmark: z.string(),
  city: z.string(),
  state: z.string(),
  pincode: z.string(),
};
export const addressResponseSchema = z.object({
  ...addressFields,
  id: z.uuid(),
  label: z.string(),
  latitude: z.number(),
  longitude: z.number(),
}) satisfies z.ZodType<Address>;
export const addressListSchema = z.array(addressResponseSchema);

export const billSchema = z.object({
  subtotalPaise: z.number(),
  discountPaise: z.number(),
  packagingFeePaise: z.number(),
  deliveryFeePaise: z.number(),
  platformFeePaise: z.number(),
  foodTaxPaise: z.number(),
  serviceTaxPaise: z.number(),
  totalPaise: z.number(),
}) satisfies z.ZodType<Bill>;

export const quoteResponseSchema = z.object({
  bill: billSchema.nullable(),
  distanceMeters: z.number(),
  coupon: z.object({ code: z.string(), problem: nullableText }).nullable(),
  problems: problemsSchema,
}) satisfies z.ZodType<Quote>;

export const orderTimelineSchema = z.array(
  z.object({
    status: z.enum(ORDER_STATUSES),
    actor: z.enum(ORDER_ACTORS),
    reason: z.enum(ORDER_STOP_REASONS).nullable(),
    at: z.string(),
  }),
) satisfies z.ZodType<OrderEvent[]>;

export const orderSchema = z.object({
  id: z.uuid(),
  number: z.number(),
  status: z.enum(ORDER_STATUSES),
  createdAt: z.string(),
  restaurantName: z.string(),
  branchName: z.string(),
  contactName: nullableText,
  contactPhone: z.string(),
  address: z.object(addressFields),
  instructions: z.string(),
  lines: z.array(z.object(lineFields)),
  couponCode: nullableText,
  bill: billSchema,
  payment: orderPaymentSchema,
  timeline: orderTimelineSchema,
  answerBy: nullableText,
  readyBy: nullableText,
  canCancel: z.boolean(),
}) satisfies z.ZodType<Order>;

export const paymentStartSchema = z.object({
  order: orderSchema,
  checkout: onlineCheckoutSchema.nullable(),
}) satisfies z.ZodType<PaymentStart>;

export const couponSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  kind: z.enum(COUPON_KINDS),
  value: z.number(),
  maxDiscountPaise: z.number().nullable(),
  minSubtotalPaise: z.number(),
  startsAt: z.string(),
  endsAt: nullableText,
  totalLimit: z.number().nullable(),
  perCustomerLimit: z.number().nullable(),
  isActive: z.boolean(),
  usedCount: z.number(),
}) satisfies z.ZodType<Coupon>;
export const couponPageSchema = pageOf(couponSchema);

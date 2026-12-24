import {
  KITCHEN_STEPS,
  type NotificationList,
  ORDER_STATUSES,
  type OrderSummary,
  type Page,
  type Reordered,
  RESTAURANT_REASONS,
  type RestaurantOrder,
} from '@tastora/types';
import { z } from 'zod';
import { riderFields } from './delivery';
import { nullableText, pageFields, pageOf } from './fields';
import { cartSchema, lineFields, orderTimelineSchema } from './ordering';

// --- Requests ---

export const orderListQuerySchema = z.strictObject(pageFields);

export const reorderSchema = z.strictObject({
  /** Empties a cart that has something in it. Without it, that is refused. */
  replace: z.boolean().default(false),
});

export const restaurantOrderListQuerySchema = z.strictObject({
  /** `active` is the kitchen's queue, oldest first. `past` is finished, latest first. */
  stage: z.enum(['active', 'past']).default('active'),
  branchId: z.uuid().optional(),
  ...pageFields,
});

export const acceptOrderSchema = z.strictObject({
  prepMinutes: z
    .number('Enter the minutes.')
    .int('Enter whole minutes.')
    .min(5, 'Allow at least 5 minutes.')
    .max(120, 'Enter up to 120 minutes.'),
});
export const stopOrderSchema = z.strictObject({
  reason: z.enum(RESTAURANT_REASONS, 'Choose a reason.'),
});
export const kitchenStepSchema = z.strictObject({ status: z.enum(KITCHEN_STEPS) });

/** Marks what was on screen as read, but nothing that came after it. */
export const readNotificationsSchema = z.strictObject({ until: z.iso.datetime() });

export type OrderListQuery = z.output<typeof orderListQuerySchema>;
export type ReorderInput = z.output<typeof reorderSchema>;
export type RestaurantOrderListQuery = z.output<typeof restaurantOrderListQuerySchema>;
export type AcceptOrderInput = z.output<typeof acceptOrderSchema>;
export type StopOrderInput = z.output<typeof stopOrderSchema>;
export type KitchenStepInput = z.output<typeof kitchenStepSchema>;
export type ReadNotificationsInput = z.output<typeof readNotificationsSchema>;

// --- Responses ---

export const orderPageSchema = pageOf(
  z.object({
    id: z.uuid(),
    number: z.number(),
    status: z.enum(ORDER_STATUSES),
    createdAt: z.string(),
    restaurantName: z.string(),
    branchName: z.string(),
    dishes: z.array(z.object({ name: z.string(), quantity: z.number() })),
    totalPaise: z.number(),
  }),
) satisfies z.ZodType<Page<OrderSummary>>;

export const restaurantOrderSchema = z.object({
  id: z.uuid(),
  number: z.number(),
  status: z.enum(ORDER_STATUSES),
  branchId: z.uuid(),
  branchName: z.string(),
  customerName: nullableText,
  placedAt: z.string(),
  answerBy: nullableText,
  readyBy: nullableText,
  lines: z.array(z.object(lineFields)),
  foodPaise: z.number(),
  timeline: orderTimelineSchema,
  rider: z.object(riderFields).nullable(),
}) satisfies z.ZodType<RestaurantOrder>;
export const restaurantOrderPageSchema = pageOf(restaurantOrderSchema);

export const reorderedSchema = z.object({
  cart: cartSchema,
  missing: z.array(z.string()),
}) satisfies z.ZodType<Reordered>;

export const notificationListSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      orderId: z.uuid().nullable(),
      ticketId: z.uuid().nullable(),
      title: z.string().nullable(),
      message: z.string(),
      createdAt: z.string(),
      isRead: z.boolean(),
    }),
  ),
  unreadCount: z.number(),
}) satisfies z.ZodType<NotificationList>;

/** 12345678 → “1234 5678”, easier to read out. */
export const formatOrderNumber = (number: number): string =>
  String(number).replace(/(\d{4})(?=\d)/, '$1 ');

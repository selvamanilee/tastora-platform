import {
  type AdminBranch,
  type AdminOrder,
  type AdminOrderSummary,
  type AdminReview,
  type AdminUser,
  type Analytics,
  type AuditEntry,
  type CommissionRecord,
  type CommissionSettings,
  type Dashboard,
  DELIVERY_STATUSES,
  EXPORTS,
  FINANCE_CHECKS,
  type FinanceReport,
  FINISH_OUTCOMES,
  ORDER_STATUSES,
  ORDER_VIEWS,
  type Page,
  type PartnerBalance,
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  PERMISSION_NEEDS,
  type RestaurantAccount,
  type RestaurantAnalytics,
  type RestaurantDue,
  type RestaurantRate,
  RESTAURANT_STATUSES,
  type RolePermissions,
  type Settlement,
  SETTLEMENT_STATUSES,
  type SettlementSummary,
  STAFF_PERMISSIONS,
  STAFF_ROLES,
  TRANSFER_KINDS,
  VEHICLES,
  WORK_KINDS,
} from '@tastora/types';
import { z } from 'zod';
import { userSummarySchema } from './auth';
import { nullableText, pageFields, pageOf, searchField, text } from './fields';
import { billSchema, lineFields, orderTimelineSchema } from './ordering';

// --- Requests ---

const DAY_MS = 24 * 60 * 60_000;
export const MAX_RANGE_DAYS = 366;
const day = z.iso.date('Choose a day.');
const rangeFields = { from: day, to: day };
interface Range {
  from: string;
  to: string;
}
const isInOrder = ({ from, to }: Range) => from <= to;
const isShort = ({ from, to }: Range) =>
  (Date.parse(to) - Date.parse(from)) / DAY_MS < MAX_RANGE_DAYS;
export const dayRangeSchema = z
  .strictObject(rangeFields)
  .refine(isInOrder, { path: ['to'], message: 'Choose a day after the first one.' })
  .refine(isShort, { path: ['to'], message: 'Choose up to a year.' });

const basisPoints = z
  .number('Enter a percentage.')
  .int('Use up to two decimals.')
  .min(0, 'Enter a percentage, or 0.')
  .max(5000, 'Enter up to 50%.');
const amountPaise = z
  .number('Enter an amount.')
  .int()
  .min(100, 'Enter at least ₹1.')
  .max(1_000_000_000, 'Enter up to ₹1,00,00,000.');

export const rolePermissionsInputSchema = z.strictObject({
  permissions: z
    .array(z.enum(STAFF_PERMISSIONS))
    .transform((list) => [...new Set(list)])
    .refine(
      (list) => list.every((p) => !PERMISSION_NEEDS[p] || list.includes(PERMISSION_NEEDS[p])),
      'Someone who can change something must also be able to see it.',
    ),
});

export const auditListQuerySchema = z.strictObject({
  /** The person who acted: a name or an email address. */
  search: searchField,
  /** Such as `order`. */
  entityType: z.string().max(60).optional(),
  entityId: z.uuid().optional(),
  from: day.optional(),
  to: day.optional(),
  ...pageFields,
});

export const adminOrderListQuerySchema = z.strictObject({
  view: z.enum(ORDER_VIEWS).default('all'),
  status: z.enum(ORDER_STATUSES).optional(),
  from: day.optional(),
  to: day.optional(),
  search: searchField,
  ...pageFields,
});
export const finishOrderSchema = z.strictObject({
  outcome: z.enum(FINISH_OUTCOMES, 'Choose what happened.'),
  /** Whether the delivery partner is paid for the trip. */
  payPartner: z.boolean(),
  reason: text(500, 'Say how you know, for the records.'),
});

export const adminBranchListQuerySchema = z.strictObject({ search: searchField, ...pageFields });
export const branchAcceptingSchema = z.discriminatedUnion('isAcceptingOrders', [
  z.strictObject({ isAcceptingOrders: z.literal(true) }),
  z.strictObject({
    isAcceptingOrders: z.literal(false),
    reason: text(500, 'Say why, for the records.'),
  }),
]);

export const adminReviewListQuerySchema = z.strictObject({
  search: searchField,
  isHidden: z.enum(['true', 'false']).optional(),
  ...pageFields,
});

export const commissionSettingsSchema = z.strictObject({
  basisPoints,
}) satisfies z.ZodType<CommissionSettings>;
export const restaurantRateInputSchema = z.strictObject({ basisPoints: basisPoints.nullable() });
export const restaurantRateListQuerySchema = z.strictObject({ search: searchField, ...pageFields });
export const commissionListQuerySchema = z.strictObject({
  search: searchField,
  from: day.optional(),
  to: day.optional(),
  ...pageFields,
});

export const adjustmentInputSchema = z.strictObject({
  /** Made once for each adjustment that is meant, and sent again when retrying. */
  id: z.uuid(),
  orderId: z.uuid().nullable().default(null),
  amountPaise: z
    .number('Enter an amount.')
    .int()
    .min(-1_000_000_000)
    .max(1_000_000_000, 'Enter up to ₹1,00,00,000.')
    .refine((amount) => Math.abs(amount) >= 100, 'Enter at least ₹1.'),
  note: text(300, 'Say why. The restaurant sees it.'),
});

export const settlementsDueQuerySchema = z.strictObject({ until: day });
export const createSettlementsSchema = z.strictObject({
  until: day,
  restaurantIds: z.array(z.uuid()).min(1, 'Choose a restaurant.').max(500),
});
export const settlementListQuerySchema = z.strictObject({
  status: z.enum(SETTLEMENT_STATUSES).optional(),
  search: searchField,
  ...pageFields,
});
export const ownSettlementListQuerySchema = z.strictObject(pageFields);
const reference = text(100, 'Enter the reference, so the payment can be found.');
export const paySettlementSchema = z.strictObject({ reference });

export const partnerBalanceListQuerySchema = z.strictObject({
  /** `owed` by Tastora, or partners `holding` its cash. */
  show: z.enum(['all', 'owed', 'holding']).default('all'),
  search: searchField,
  ...pageFields,
});
export const transferInputSchema = z.strictObject({
  id: z.uuid(),
  kind: z.enum(TRANSFER_KINDS, 'Choose which way the money went.'),
  amountPaise,
  reference,
});

export const exportNameSchema = z.enum(EXPORTS);

export type DayRangeInput = z.output<typeof dayRangeSchema>;
export type RolePermissionsInput = z.output<typeof rolePermissionsInputSchema>;
export type AuditListQuery = z.output<typeof auditListQuerySchema>;
export type AdminOrderListQuery = z.output<typeof adminOrderListQuerySchema>;
export type FinishOrderInput = z.output<typeof finishOrderSchema>;
export type AdminBranchListQuery = z.output<typeof adminBranchListQuerySchema>;
export type BranchAcceptingInput = z.output<typeof branchAcceptingSchema>;
export type AdminReviewListQuery = z.output<typeof adminReviewListQuerySchema>;
export type CommissionSettingsInput = z.output<typeof commissionSettingsSchema>;
export type RestaurantRateInput = z.output<typeof restaurantRateInputSchema>;
export type RestaurantRateListQuery = z.output<typeof restaurantRateListQuerySchema>;
export type CommissionListQuery = z.output<typeof commissionListQuerySchema>;
export type AdjustmentInput = z.output<typeof adjustmentInputSchema>;
export type SettlementsDueQuery = z.output<typeof settlementsDueQuerySchema>;
export type CreateSettlementsInput = z.output<typeof createSettlementsSchema>;
export type SettlementListQuery = z.output<typeof settlementListQuerySchema>;
export type OwnSettlementListQuery = z.output<typeof ownSettlementListQuerySchema>;
export type PaySettlementInput = z.output<typeof paySettlementSchema>;
export type PartnerBalanceListQuery = z.output<typeof partnerBalanceListQuerySchema>;
export type TransferInput = z.output<typeof transferInputSchema>;

// --- Responses ---

const activityFields = { placed: z.number(), delivered: z.number(), salesPaise: z.number() };
export const dashboardSchema = z.object({
  work: z.array(z.object({ kind: z.enum(WORK_KINDS), count: z.number() })),
  now: z
    .object({ activeOrders: z.number(), partnersOnline: z.number(), restaurantsOpen: z.number() })
    .nullable(),
  today: z.object(activityFields).nullable(),
  yesterday: z.object(activityFields).nullable(),
}) satisfies z.ZodType<Dashboard>;

const rangeResponse = { from: z.string(), to: z.string() };
export const analyticsSchema = z.object({
  ...rangeResponse,
  days: z.array(z.object({ day: z.string(), ...activityFields })),
  outcomes: z.array(z.object({ status: z.enum(ORDER_STATUSES), count: z.number() })),
  newCustomers: z.number(),
  activeCustomers: z.number(),
  averageMinutes: z.number().nullable(),
  topRestaurants: z.array(
    z.object({ id: z.uuid(), name: z.string(), delivered: z.number(), salesPaise: z.number() }),
  ),
}) satisfies z.ZodType<Analytics>;

export const restaurantAnalyticsSchema = z.object({
  ...rangeResponse,
  days: z.array(z.object({ day: z.string(), delivered: z.number(), foodPaise: z.number() })),
  delivered: z.number(),
  stopped: z.number(),
  foodPaise: z.number(),
  packagingFeePaise: z.number(),
  commissionPaise: z.number(),
  adjustmentsPaise: z.number(),
  earningPaise: z.number(),
  topDishes: z.array(z.object({ name: z.string(), quantity: z.number(), salesPaise: z.number() })),
}) satisfies z.ZodType<RestaurantAnalytics>;

export const financeReportSchema = z.object({
  ...rangeResponse,
  orders: z.object({ delivered: z.number(), undelivered: z.number(), stopped: z.number() }),
  money: z.object({
    receivedPaise: z.number(),
    onlinePaise: z.number(),
    cashPaise: z.number(),
    refundsPaise: z.number(),
    restaurantsPaise: z.number(),
    partnersPaise: z.number(),
    taxPaise: z.number(),
    gatewayPaise: z.number(),
    tastoraPaise: z.number(),
  }),
  income: z.object({
    commissionPaise: z.number(),
    deliveryFeesPaise: z.number(),
    platformFeesPaise: z.number(),
    discountsPaise: z.number(),
    partnerPayPaise: z.number(),
    gatewayFeesPaise: z.number(),
    refundsPaise: z.number(),
    undeliveredPaise: z.number(),
    adjustmentsPaise: z.number(),
  }),
  owed: z.object({
    restaurantsPaise: z.number(),
    settlementsPaise: z.number(),
    partnersPaise: z.number(),
    cashHeldPaise: z.number(),
  }),
  checks: z.array(
    z.object({
      check: z.enum(FINANCE_CHECKS),
      expectedPaise: z.number(),
      actualPaise: z.number(),
    }),
  ),
}) satisfies z.ZodType<FinanceReport>;

export const rolePermissionsSchema = z.object({
  role: z.enum(STAFF_ROLES),
  permissions: z.array(z.enum(STAFF_PERMISSIONS)),
  people: z.number(),
}) satisfies z.ZodType<RolePermissions>;
export const rolePermissionsListSchema = z.array(rolePermissionsSchema);

export const auditPageSchema = pageOf(
  z.object({
    id: z.uuid(),
    actorName: nullableText,
    actorId: nullableText,
    action: z.string(),
    entityType: z.string(),
    entityId: z.string(),
    details: z.record(z.string(), z.unknown()),
    createdAt: z.string(),
  }),
) satisfies z.ZodType<Page<AuditEntry>>;

const orderSummarySchema = z.object({
  id: z.uuid(),
  number: z.number(),
  status: z.enum(ORDER_STATUSES),
  createdAt: z.string(),
  readyBy: nullableText,
  customerName: nullableText,
  restaurantName: z.string(),
  branchName: z.string(),
  partnerName: nullableText,
  provider: z.enum(PAYMENT_PROVIDERS).nullable(),
  totalPaise: z.number(),
}) satisfies z.ZodType<AdminOrderSummary>;
export const adminOrderPageSchema = pageOf(orderSummarySchema);

export const adjustmentSchema = z.object({
  id: z.uuid(),
  amountPaise: z.number(),
  note: z.string(),
  createdAt: z.string(),
});
export const adminOrderSchema = orderSummarySchema.extend({
  customer: z.object({ id: z.uuid(), name: nullableText, phone: z.string() }),
  restaurantId: z.uuid(),
  address: z.string(),
  instructions: z.string(),
  lines: z.array(z.object(lineFields)),
  bill: billSchema,
  couponCode: nullableText,
  timeline: orderTimelineSchema,
  payments: z.array(
    z.object({
      id: z.uuid(),
      provider: z.enum(PAYMENT_PROVIDERS),
      status: z.enum(PAYMENT_STATUSES),
      amountPaise: z.number(),
      refundedPaise: z.number(),
    }),
  ),
  deliveries: z.array(
    z.object({
      id: z.uuid(),
      partnerId: z.uuid(),
      partnerName: nullableText,
      phone: nullableText,
      vehicle: z.enum(VEHICLES),
      status: z.enum(DELIVERY_STATUSES),
      offeredAt: z.string(),
      endedAt: nullableText,
      earnedPaise: z.number(),
      collectedPaise: z.number(),
    }),
  ),
  commission: z
    .object({
      basisPoints: z.number(),
      commissionPaise: z.number(),
      earningPaise: z.number(),
      isSettled: z.boolean(),
    })
    .nullable(),
  adjustments: z.array(adjustmentSchema),
  tickets: z.array(z.object({ id: z.uuid(), subject: z.string(), isResolved: z.boolean() })),
  canStop: z.boolean(),
  canRelease: z.boolean(),
  canFinish: z.boolean(),
}) satisfies z.ZodType<AdminOrder>;

export const adminUserSchema = userSummarySchema.extend({
  statusReason: nullableText,
  orders: z.object({
    placed: z.number(),
    delivered: z.number(),
    spentPaise: z.number(),
    latest: z.array(orderSummarySchema),
  }),
  restaurant: z
    .object({ id: z.uuid(), name: z.string(), status: z.enum(RESTAURANT_STATUSES) })
    .nullable(),
  deliveryPartnerId: nullableText,
  openTickets: z.number(),
}) satisfies z.ZodType<AdminUser>;

export const adminBranchSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  restaurantId: z.uuid(),
  restaurantName: z.string(),
  restaurantStatus: z.enum(RESTAURANT_STATUSES),
  address: z.string(),
  city: z.string(),
  phone: z.string(),
  isAcceptingOrders: z.boolean(),
  isOpen: z.boolean(),
  activeOrders: z.number(),
}) satisfies z.ZodType<AdminBranch>;
export const adminBranchPageSchema = pageOf(adminBranchSchema) satisfies z.ZodType<
  Page<AdminBranch>
>;

export const adminReviewSchema = z.object({
  id: z.uuid(),
  restaurantName: z.string(),
  authorName: nullableText,
  rating: z.number(),
  comment: z.string(),
  updatedAt: z.string(),
  hiddenReason: nullableText,
}) satisfies z.ZodType<AdminReview>;
export const adminReviewPageSchema = pageOf(adminReviewSchema) satisfies z.ZodType<
  Page<AdminReview>
>;

export const restaurantRateSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  basisPoints: z.number().nullable(),
});
export const restaurantRatePageSchema = pageOf(restaurantRateSchema) satisfies z.ZodType<
  Page<RestaurantRate>
>;
export const commissionPageSchema = pageOf(
  z.object({
    id: z.uuid(),
    orderId: z.uuid(),
    orderNumber: z.number(),
    restaurantName: z.string(),
    completedAt: z.string(),
    foodPaise: z.number(),
    packagingFeePaise: z.number(),
    basisPoints: z.number(),
    commissionPaise: z.number(),
    earningPaise: z.number(),
    isSettled: z.boolean(),
  }),
) satisfies z.ZodType<Page<CommissionRecord>>;

export const settlementsDueSchema = z.array(
  z.object({
    restaurantId: z.uuid(),
    restaurantName: z.string(),
    orderCount: z.number(),
    earningPaise: z.number(),
    adjustmentsPaise: z.number(),
    heldCount: z.number(),
    amountPaise: z.number(),
  }),
) satisfies z.ZodType<RestaurantDue[]>;

const settlementSummarySchema = z.object({
  id: z.uuid(),
  restaurantName: z.string(),
  status: z.enum(SETTLEMENT_STATUSES),
  amountPaise: z.number(),
  orderCount: z.number(),
  until: z.string(),
  reference: nullableText,
  createdAt: z.string(),
  closedAt: nullableText,
}) satisfies z.ZodType<SettlementSummary>;
export const settlementListSchema = z.array(settlementSummarySchema);
export const settlementPageSchema = pageOf(settlementSummarySchema);
export const settlementSchema = settlementSummarySchema.extend({
  orders: z.array(
    z.object({
      number: z.number(),
      completedAt: z.string(),
      foodPaise: z.number(),
      packagingFeePaise: z.number(),
      commissionPaise: z.number(),
      amountPaise: z.number(),
    }),
  ),
  adjustments: z.array(adjustmentSchema),
}) satisfies z.ZodType<Settlement>;

export const restaurantAccountSchema = z.object({
  unsettledPaise: z.number(),
  basisPoints: z.number(),
}) satisfies z.ZodType<RestaurantAccount>;

export const partnerBalancePageSchema = pageOf(
  z.object({
    partnerId: z.uuid(),
    name: nullableText,
    phone: nullableText,
    earnedPaise: z.number(),
    collectedPaise: z.number(),
    balancePaise: z.number(),
  }),
) satisfies z.ZodType<Page<PartnerBalance>>;

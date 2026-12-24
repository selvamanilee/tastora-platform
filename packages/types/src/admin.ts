import type { UserSummary } from './auth';
import type { DeliveryStatus, Vehicle } from './delivery';
import type { Bill, OrderLine, OrderStatus } from './ordering';
import type { OrderEvent } from './orders';
import type { PaymentProvider, PaymentStatus } from './payments';
import type { RestaurantStatus } from './restaurant';

/** Days in India, such as `2026-12-24`. Both are included. */
export interface DayRange {
  from: string;
  to: string;
}

// --- Dashboard and reports ---

/** Something that waits for staff, limited to what the person may open. */
export const WORK_KINDS = [
  'restaurants_in_review',
  'partners_in_review',
  'orders_late',
  'orders_undelivered',
  'tickets_open',
  'refunds_failed',
  'settlements_pending',
] as const;
export type WorkKind = (typeof WORK_KINDS)[number];

export interface Dashboard {
  work: { kind: WorkKind; count: number }[];
  /** Null without permission to see orders. */
  now: { activeOrders: number; partnersOnline: number; restaurantsOpen: number } | null;
  /** Null without permission to see reports. */
  today: Activity | null;
  yesterday: Activity | null;
}

export interface Activity {
  /** Orders that reached a restaurant. */
  placed: number;
  delivered: number;
  /** What customers paid for delivered orders. */
  salesPaise: number;
}

export interface DayActivity extends Activity {
  day: string;
}

export interface Analytics extends DayRange {
  days: DayActivity[];
  /** How orders ended that were placed in this time. */
  outcomes: { status: OrderStatus; count: number }[];
  newCustomers: number;
  /** Customers with a delivered order. */
  activeCustomers: number;
  /** From placing to delivery. Null when nothing was delivered. */
  averageMinutes: number | null;
  topRestaurants: { id: string; name: string; delivered: number; salesPaise: number }[];
}

/** For one restaurant, about its own orders. */
export interface RestaurantAnalytics extends DayRange {
  days: { day: string; delivered: number; foodPaise: number }[];
  delivered: number;
  /** Turned down, or stopped by the restaurant. */
  stopped: number;
  foodPaise: number;
  packagingFeePaise: number;
  commissionPaise: number;
  adjustmentsPaise: number;
  /** Food and packaging, less commission, with adjustments. */
  earningPaise: number;
  topDishes: { name: string; quantity: number; salesPaise: number }[];
}

export const FINANCE_CHECKS = [
  'bills_paid',
  'stopped_refunded',
  'cash_collected',
  'commission_recorded',
  'settlements_add_up',
] as const;
export type FinanceCheck = (typeof FINANCE_CHECKS)[number];

/** Every amount is added up from orders that ended in this time. */
export interface FinanceReport extends DayRange {
  orders: { delivered: number; undelivered: number; stopped: number };
  /** What customers paid, and who it belongs to. The parts add up to the total. */
  money: {
    receivedPaise: number;
    onlinePaise: number;
    cashPaise: number;
    refundsPaise: number;
    restaurantsPaise: number;
    partnersPaise: number;
    taxPaise: number;
    gatewayPaise: number;
    tastoraPaise: number;
  };
  /** How Tastora's part comes about. Costs are below zero. */
  income: {
    commissionPaise: number;
    deliveryFeesPaise: number;
    platformFeesPaise: number;
    discountsPaise: number;
    partnerPayPaise: number;
    gatewayFeesPaise: number;
    refundsPaise: number;
    undeliveredPaise: number;
    adjustmentsPaise: number;
  };
  /** At this moment, whatever the days chosen. */
  owed: {
    restaurantsPaise: number;
    /** Worked out already, and waiting to be paid. Part of the above. */
    settlementsPaise: number;
    partnersPaise: number;
    /** Cash that partners hold beyond what they earned. */
    cashHeldPaise: number;
  };
  /** Two ways to the same amount. They differ when something is wrong. */
  checks: { check: FinanceCheck; expectedPaise: number; actualPaise: number }[];
}

export const EXPORTS = ['orders', 'payments', 'refunds', 'settlements', 'transfers'] as const;
export type ExportName = (typeof EXPORTS)[number];

// --- Orders ---

/** `late`: under way, and an hour past the time the kitchen gave. */
export const ORDER_VIEWS = ['all', 'active', 'late', 'undelivered'] as const;
export type OrderView = (typeof ORDER_VIEWS)[number];

export interface AdminOrderSummary {
  id: string;
  number: number;
  status: OrderStatus;
  createdAt: string;
  readyBy: string | null;
  customerName: string | null;
  restaurantName: string;
  branchName: string;
  partnerName: string | null;
  provider: PaymentProvider | null;
  totalPaise: number;
}

export interface AdminOrder extends AdminOrderSummary {
  customer: { id: string; name: string | null; phone: string };
  restaurantId: string;
  address: string;
  instructions: string;
  lines: OrderLine[];
  bill: Bill;
  couponCode: string | null;
  timeline: OrderEvent[];
  payments: {
    id: string;
    provider: PaymentProvider;
    status: PaymentStatus;
    amountPaise: number;
    refundedPaise: number;
  }[];
  deliveries: {
    id: string;
    partnerId: string;
    partnerName: string | null;
    phone: string | null;
    vehicle: Vehicle;
    status: DeliveryStatus;
    offeredAt: string;
    endedAt: string | null;
    earnedPaise: number;
    collectedPaise: number;
  }[];
  commission: {
    basisPoints: number;
    commissionPaise: number;
    earningPaise: number;
    isSettled: boolean;
  } | null;
  adjustments: Adjustment[];
  tickets: { id: string; subject: string; isResolved: boolean }[];
  /** What staff can do now, whoever is asking. */
  canStop: boolean;
  canRelease: boolean;
  canFinish: boolean;
}

/** How staff finish an order that a partner collected and never reported on. */
export const FINISH_OUTCOMES = ['delivered', 'undelivered'] as const;
export type FinishOutcome = (typeof FINISH_OUTCOMES)[number];

// --- People and places ---

export interface AdminUser extends UserSummary {
  statusReason: string | null;
  orders: { placed: number; delivered: number; spentPaise: number; latest: AdminOrderSummary[] };
  restaurant: { id: string; name: string; status: RestaurantStatus } | null;
  deliveryPartnerId: string | null;
  openTickets: number;
}

export interface AdminBranch {
  id: string;
  name: string;
  restaurantId: string;
  restaurantName: string;
  restaurantStatus: RestaurantStatus;
  address: string;
  city: string;
  phone: string;
  isAcceptingOrders: boolean;
  isOpen: boolean;
  activeOrders: number;
}

export interface AdminReview {
  id: string;
  restaurantName: string;
  authorName: string | null;
  rating: number;
  comment: string;
  updatedAt: string;
  hiddenReason: string | null;
}

export interface AuditEntry {
  id: string;
  /** Null when someone acted from the command line. */
  actorName: string | null;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

// --- Commission and settlements ---

export interface CommissionSettings {
  basisPoints: number;
}

export interface CommissionRecord {
  id: string;
  orderId: string;
  orderNumber: number;
  restaurantName: string;
  completedAt: string;
  foodPaise: number;
  packagingFeePaise: number;
  basisPoints: number;
  commissionPaise: number;
  earningPaise: number;
  isSettled: boolean;
}

export interface RestaurantRate {
  id: string;
  name: string;
  /** Null for the usual rate. */
  basisPoints: number | null;
}

export interface Adjustment {
  id: string;
  /** Below zero when the restaurant pays. */
  amountPaise: number;
  note: string;
  createdAt: string;
}

/** What one restaurant would be paid for days that are over. */
export interface RestaurantDue {
  restaurantId: string;
  restaurantName: string;
  orderCount: number;
  earningPaise: number;
  adjustmentsPaise: number;
  /** Left out for now, because support has not answered a question about the order. */
  heldCount: number;
  amountPaise: number;
}

export const SETTLEMENT_STATUSES = ['pending', 'paid', 'cancelled'] as const;
export type SettlementStatus = (typeof SETTLEMENT_STATUSES)[number];

export interface SettlementSummary {
  id: string;
  restaurantName: string;
  status: SettlementStatus;
  amountPaise: number;
  orderCount: number;
  until: string;
  reference: string | null;
  createdAt: string;
  closedAt: string | null;
}

export interface Settlement extends SettlementSummary {
  /** Empty once cancelled. */
  orders: {
    number: number;
    completedAt: string;
    foodPaise: number;
    packagingFeePaise: number;
    commissionPaise: number;
    amountPaise: number;
  }[];
  adjustments: Adjustment[];
}

/** What a restaurant's owner sees of their money. */
export interface RestaurantAccount {
  /** Earned, and not in a settlement yet. */
  unsettledPaise: number;
  basisPoints: number;
}

export interface PartnerBalance {
  partnerId: string;
  name: string | null;
  phone: string | null;
  earnedPaise: number;
  collectedPaise: number;
  balancePaise: number;
}

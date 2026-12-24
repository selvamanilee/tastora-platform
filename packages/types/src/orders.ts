import type { Rider } from './delivery';
import type { Cart, OrderLine, OrderStatus } from './ordering';

export const ORDER_ACTORS = ['customer', 'restaurant', 'rider', 'staff', 'system'] as const;
export type OrderActor = (typeof ORDER_ACTORS)[number];

/** Why a restaurant turns an order down, or stops one it took. */
export const RESTAURANT_REASONS = ['sold_out', 'too_busy', 'closing', 'other'] as const;
export type RestaurantReason = (typeof RESTAURANT_REASONS)[number];
/** `no_answer`: the restaurant did not answer in time. The last three come from delivery partners. */
export const ORDER_STOP_REASONS = [
  ...RESTAURANT_REASONS,
  'no_answer',
  'unreachable',
  'wrong_address',
  'refused',
] as const;
export type OrderStopReason = (typeof ORDER_STOP_REASONS)[number];

/** The part of an order's life that a kitchen works on, in this order. */
export const KITCHEN_STATUSES = ['placed', 'accepted', 'preparing', 'ready'] as const;
/** What the kitchen can say it has done with an order it accepted. */
export const KITCHEN_STEPS = ['preparing', 'ready'] as const;
export type KitchenStep = (typeof KITCHEN_STEPS)[number];

export interface OrderEvent {
  status: OrderStatus;
  actor: OrderActor;
  reason: OrderStopReason | null;
  at: string;
}

export interface OrderSummary {
  id: string;
  number: number;
  status: OrderStatus;
  createdAt: string;
  restaurantName: string;
  branchName: string;
  dishes: { name: string; quantity: number }[];
  totalPaise: number;
}

/** What a kitchen needs. Leaves out the customer's full name, phone number, address and payment. */
export interface RestaurantOrder {
  id: string;
  number: number;
  status: OrderStatus;
  branchId: string;
  branchName: string;
  customerName: string | null;
  placedAt: string;
  /** When Tastora turns it down by itself. Null once it is answered. */
  answerBy: string | null;
  readyBy: string | null;
  lines: OrderLine[];
  /** Before any discount, fees and tax. */
  foodPaise: number;
  timeline: OrderEvent[];
  /** Who collects it. Null while nobody has accepted. */
  rider: Rider | null;
}

export interface Reordered {
  cart: Cart;
  /** Names of dishes that could not be added as they were. */
  missing: string[];
}

export interface Notification {
  id: string;
  /** What it is about: an order, or a question to support. The other is null. */
  orderId: string | null;
  ticketId: string | null;
  title: string | null;
  message: string;
  createdAt: string;
  isRead: boolean;
}

export interface NotificationList {
  /** The latest first. Older ones are left out. */
  items: Notification[];
  unreadCount: number;
}

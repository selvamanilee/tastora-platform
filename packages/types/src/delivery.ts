import type { GeoPoint } from './discovery';
import type { DocumentStatus, RestaurantStatus } from './restaurant';
import type { OrderStatus } from './ordering';

/** Partners are approved in the same steps as restaurants. */
export type DeliveryPartnerStatus = RestaurantStatus;

export const VEHICLES = ['motorbike', 'scooter', 'bicycle'] as const;
export type Vehicle = (typeof VEHICLES)[number];

export const DELIVERY_DOCUMENT_TYPES = [
  'photo_id',
  'driving_licence',
  'vehicle_registration',
] as const;
export type DeliveryDocumentType = (typeof DELIVERY_DOCUMENT_TYPES)[number];
/** A bicycle needs no licence and is not registered. */
export const requiredDocuments = (vehicle: Vehicle): readonly DeliveryDocumentType[] =>
  vehicle === 'bicycle' ? ['photo_id'] : DELIVERY_DOCUMENT_TYPES;

export interface DeliveryDocument {
  id: string;
  type: DeliveryDocumentType;
  fileName: string;
  status: DocumentStatus;
  /** Why it was rejected. */
  note: string | null;
  uploadedAt: string;
}

export interface OwnDeliveryPartner {
  id: string;
  status: DeliveryPartnerStatus;
  statusReason: string | null;
  vehicle: Vehicle;
  vehicleNumber: string | null;
  documents: DeliveryDocument[];
  /** Documents that still have to be supplied or replaced. */
  missing: DeliveryDocumentType[];
  isOnline: boolean;
}

export interface JobStop extends GeoPoint {
  address: string;
}

/** An order that a partner is offered or is delivering. */
export interface DeliveryJob {
  id: string;
  status: 'offered' | 'accepted' | 'picked_up';
  /** When the offer goes to someone else. Null once it is accepted. */
  expiresAt: string | null;
  orderNumber: number;
  orderStatus: OrderStatus;
  /** When the kitchen expects to be done. */
  readyBy: string | null;
  payPaise: number;
  /** From the restaurant to the customer, in a straight line. */
  distanceMeters: number;
  /** Cash to take from the customer. Zero when the order is paid. */
  collectPaise: number;
  dishes: { name: string; quantity: number }[];
  restaurant: JobStop & { name: string; branchName: string; phone: string };
  /** Such as “Bengaluru 560038”. All that is known of the customer before accepting. */
  area: string;
  /** Null until accepted. The phone number is null until the food is collected. */
  customer: (JobStop & { name: string | null; instructions: string; phone: string | null }) | null;
}

export interface CurrentJob {
  job: DeliveryJob | null;
}

/** Why an order could not be handed over. */
export const UNDELIVERED_REASONS = ['unreachable', 'wrong_address', 'refused', 'other'] as const;
export type UndeliveredReason = (typeof UNDELIVERED_REASONS)[number];

export interface DeliveryRecord {
  id: string;
  orderNumber: number;
  restaurantName: string;
  branchName: string;
  status: 'delivered' | 'undelivered';
  endedAt: string;
  distanceMeters: number;
  payPaise: number;
  collectedPaise: number;
}

export interface Earned {
  payPaise: number;
  deliveries: number;
  /** Cash taken from customers, which belongs to Tastora. */
  collectedPaise: number;
}
/** Days begin at midnight in India, and weeks on Monday. */
export interface Earnings {
  today: Earned;
  thisWeek: Earned;
  allTime: Earned;
  account: PartnerAccount;
}

export const TRANSFER_KINDS = ['paid_out', 'cash_in'] as const;
export type TransferKind = (typeof TRANSFER_KINDS)[number];
/** `paid_out` went from Tastora to the partner. `cash_in` is cash the partner handed over. */
export interface PartnerTransfer {
  id: string;
  kind: TransferKind;
  amountPaise: number;
  reference: string;
  createdAt: string;
}
export interface PartnerAccount {
  /** What Tastora owes the partner. Below zero when the partner holds more cash than they earned. */
  balancePaise: number;
  /** The latest first. Older ones are left out. */
  transfers: PartnerTransfer[];
}

/** The life of one offer of an order to one partner. */
export const DELIVERY_STATUSES = [
  'offered',
  'accepted',
  'picked_up',
  'delivered',
  'undelivered',
  'declined',
  'expired',
  'released',
  'cancelled',
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

/** Where a customer's order is. */
export interface Tracking {
  status: OrderStatus;
  /** Null until someone has accepted. The phone number is null until the food is collected. */
  rider: (Rider & { phone: string | null }) | null;
  /** To give to the partner at the door. Null until the food is collected. */
  code: string | null;
  /** Shared only between collecting and handing over. */
  location: RiderLocation | null;
  restaurant: GeoPoint;
  destination: GeoPoint;
}
export interface Rider {
  name: string | null;
  vehicle: Vehicle;
  vehicleNumber: string | null;
}
export interface RiderLocation extends GeoPoint {
  at: string;
}

/** What Tastora pays for a trip. */
export interface DeliveryPay {
  payBasePaise: number;
  /** Covered by the base pay. */
  payIncludedMeters: number;
  /** For each kilometre started after that. */
  payPerKmPaise: number;
}

export interface AdminDeliveryPartnerSummary {
  id: string;
  name: string | null;
  contact: string | null;
  vehicle: Vehicle;
  status: DeliveryPartnerStatus;
  isOnline: boolean;
  submittedAt: string | null;
  createdAt: string;
}

export interface AdminDeliveryPartner extends OwnDeliveryPartner {
  person: { id: string; name: string | null; email: string | null; phone: string | null };
  submittedAt: string | null;
  earned: Earned;
  account: PartnerAccount;
}

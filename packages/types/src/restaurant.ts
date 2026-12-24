import type { Cuisine } from './catalog';

/** draft or rejected → in_review → approved or rejected. approved ↔ suspended. */
export const RESTAURANT_STATUSES = [
  'draft',
  'in_review',
  'approved',
  'rejected',
  'suspended',
] as const;
export type RestaurantStatus = (typeof RESTAURANT_STATUSES)[number];

export const DOCUMENT_TYPES = ['fssai_license', 'pan_card', 'gst_certificate'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
export const REQUIRED_DOCUMENTS: readonly DocumentType[] = ['fssai_license', 'pan_card'];

export const DOCUMENT_STATUSES = ['pending', 'verified', 'rejected'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/** Indian law requires every item to be marked. */
export const FOOD_TYPES = ['veg', 'egg', 'non_veg'] as const;
export type FoodType = (typeof FOOD_TYPES)[number];

/** What an owner still has to do before asking for approval. */
export const SETUP_STEPS = ['branch', 'hours', 'documents', 'menu'] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export interface RestaurantDocument {
  id: string;
  type: DocumentType;
  fileName: string;
  status: DocumentStatus;
  /** Why it was rejected. */
  note: string | null;
  uploadedAt: string;
}

export interface OwnRestaurant {
  id: string;
  name: string;
  slug: string;
  description: string;
  status: RestaurantStatus;
  /** Why it was rejected or suspended. */
  statusReason: string | null;
  fssaiNumber: string;
  gstin: string | null;
  coverImageId: string | null;
  cuisines: Cuisine[];
  documents: RestaurantDocument[];
  missing: SetupStep[];
}

export interface OpeningInterval {
  /** 0 is Sunday. */
  day: number;
  /** Minutes after midnight, India time. */
  opensAt: number;
  /** Up to 1440. At or before `opensAt` means the next day. */
  closesAt: number;
}

export interface BranchAddress {
  name: string;
  phone: string;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  deliveryRadiusMeters: number;
}

export interface Branch extends BranchAddress {
  id: string;
  isAcceptingOrders: boolean;
  hours: OpeningInterval[];
  /** Dates (YYYY-MM-DD) when the branch does not open. */
  holidays: string[];
  /** Items sold out at this branch only. */
  unavailableItemIds: string[];
}

export interface MenuVariant {
  id: string;
  name: string;
  /** Added to the item's price. */
  priceDeltaPaise: number;
}

export interface MenuAddon {
  id: string;
  name: string;
  pricePaise: number;
  isAvailable: boolean;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  foodType: FoodType;
  pricePaise: number;
  isAvailable: boolean;
  imageId: string | null;
  variants: MenuVariant[];
  addons: MenuAddon[];
}

export interface MenuCategory {
  id: string;
  name: string;
  items: MenuItem[];
}

export const UPLOAD_KINDS = ['image', 'document'] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

export const UPLOAD_RULES: Record<UploadKind, { contentTypes: string[]; maxBytes: number }> = {
  image: { contentTypes: ['image/jpeg', 'image/png', 'image/webp'], maxBytes: 8 * 1024 * 1024 },
  document: {
    contentTypes: ['application/pdf', 'image/jpeg', 'image/png'],
    maxBytes: 10 * 1024 * 1024,
  },
};

/** PUT the file to `url` with exactly the content type that was asked for. */
export interface UploadTicket {
  uploadId: string;
  url: string;
}

export interface PublicRestaurantSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  coverImageId: string | null;
  cuisines: Cuisine[];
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

export interface AdminRestaurantSummary {
  id: string;
  name: string;
  status: RestaurantStatus;
  ownerName: string | null;
  ownerContact: string | null;
  submittedAt: string | null;
  createdAt: string;
}

export interface AdminRestaurant extends OwnRestaurant {
  owner: { id: string; name: string | null; email: string | null; phone: string | null };
  submittedAt: string | null;
  branches: Branch[];
  menu: MenuCategory[];
}

export interface AdminCuisine extends Cuisine {
  sortOrder: number;
  isActive: boolean;
}

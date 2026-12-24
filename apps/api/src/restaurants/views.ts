import {
  type Branch,
  type MenuCategory,
  type MenuItem,
  type OwnRestaurant,
  REQUIRED_DOCUMENTS,
  type SetupStep,
} from '@tastora/types';
import type { Prisma } from '../generated/prisma/client';

const byAge = [{ createdAt: 'asc' as const }, { id: 'asc' as const }];

export const branchParts = {
  hours: { orderBy: [{ day: 'asc' }, { opensAt: 'asc' }] },
  holidays: { orderBy: { date: 'asc' } },
  unavailableItems: true,
} satisfies Prisma.RestaurantBranchInclude;

export const itemParts = {
  variants: { orderBy: { sortOrder: 'asc' } },
  addons: { orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.FoodItemInclude;

export const profileParts = {
  cuisines: { include: { cuisine: true }, orderBy: { cuisine: { sortOrder: 'asc' } } },
  documents: { orderBy: { type: 'asc' } },
  branches: { where: { deletedAt: null }, include: branchParts, orderBy: byAge },
  _count: { select: { items: { where: { deletedAt: null } } } },
} satisfies Prisma.RestaurantInclude;

export const currentMenu = {
  where: { deletedAt: null },
  orderBy: byAge,
  include: { items: { where: { deletedAt: null }, orderBy: byAge, include: itemParts } },
} satisfies Prisma.MenuCategoryFindManyArgs;

type BranchRow = Prisma.RestaurantBranchGetPayload<{ include: typeof branchParts }>;
type ItemRow = Prisma.FoodItemGetPayload<{ include: typeof itemParts }>;
type CategoryRow = Prisma.MenuCategoryGetPayload<{ include: typeof currentMenu.include }>;
export type ProfileRow = Prisma.RestaurantGetPayload<{ include: typeof profileParts }>;

export const toDateString = (date: Date): string => date.toISOString().slice(0, 10);

/** What anyone may know about a branch. */
export function toBranchDetails(row: BranchRow) {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    addressLine: row.addressLine,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    latitude: row.latitude,
    longitude: row.longitude,
    deliveryRadiusMeters: row.deliveryRadiusMeters,
    hours: row.hours.map(({ day, opensAt, closesAt }) => ({ day, opensAt, closesAt })),
    holidays: row.holidays.map(({ date }) => toDateString(date)),
  };
}

export const toBranch = (row: BranchRow): Branch => ({
  ...toBranchDetails(row),
  isAcceptingOrders: row.isAcceptingOrders,
  packagingFeePaise: row.packagingFeePaise,
  unavailableItemIds: row.unavailableItems.map(({ foodItemId }) => foodItemId),
});

export function toMenuItem(row: ItemRow): MenuItem {
  return {
    id: row.id,
    categoryId: row.categoryId,
    name: row.name,
    description: row.description,
    foodType: row.foodType,
    pricePaise: row.pricePaise,
    isAvailable: row.isAvailable,
    imageId: row.imageId,
    variants: row.variants.map(({ id, name, priceDeltaPaise }) => ({ id, name, priceDeltaPaise })),
    addons: row.addons.map(({ id, name, pricePaise, isAvailable }) => ({
      id,
      name,
      pricePaise,
      isAvailable,
    })),
  };
}

export const toMenuCategory = ({ id, name, items }: CategoryRow): MenuCategory => ({
  id,
  name,
  items: items.map(toMenuItem),
});

export const toCuisine = ({ id, name, slug }: { id: string; name: string; slug: string }) => ({
  id,
  name,
  slug,
});

/** What an owner still has to do before the restaurant can be reviewed. */
export function missingSteps({ branches, documents, _count }: ProfileRow): SetupStep[] {
  const supplied = documents.filter((d) => d.status !== 'rejected').map((d) => d.type);
  const done: Record<SetupStep, boolean> = {
    branch: branches.length > 0,
    hours: branches.length > 0 && branches.every((branch) => branch.hours.length > 0),
    documents:
      REQUIRED_DOCUMENTS.every((type) => supplied.includes(type)) &&
      documents.every((d) => d.status !== 'rejected'),
    menu: _count.items > 0,
  };
  return (Object.keys(done) as SetupStep[]).filter((step) => !done[step]);
}

export function toOwnRestaurant(row: ProfileRow): OwnRestaurant {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    status: row.status,
    statusReason: row.statusReason,
    fssaiNumber: row.fssaiNumber,
    gstin: row.gstin,
    coverImageId: row.coverImageId,
    cuisines: row.cuisines.map(({ cuisine }) => toCuisine(cuisine)),
    documents: row.documents.map((d) => ({
      id: d.id,
      type: d.type,
      fileName: d.fileName,
      status: d.status,
      note: d.note,
      uploadedAt: d.uploadedAt.toISOString(),
    })),
    missing: missingSteps(row),
  };
}

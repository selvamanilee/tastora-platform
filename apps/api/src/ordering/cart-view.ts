import { isOpenAt } from '@tastora/schemas';
import type { Cart, CartLine, LineProblem, OrderProblem } from '@tastora/types';
import type { Prisma } from '../generated/prisma/client';
import { branchParts, itemParts, toBranchDetails } from '../restaurants/views';

/** Far above any real order. It keeps every amount well inside a database integer. */
const MAX_SUBTOTAL_PAISE = 10_000_000;

export const cartParts = {
  branch: { include: { ...branchParts, restaurant: true } },
  coupon: true,
  items: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: { foodItem: { include: itemParts }, addons: true },
  },
} satisfies Prisma.CartInclude;

export type CartRow = Prisma.CartGetPayload<{ include: typeof cartParts }>;
type ItemRow = CartRow['items'][number];

export interface PricedLine extends CartLine {
  addons: { name: string; pricePaise: number }[];
}

export type PricedCart = Omit<Cart, 'lines'> & { lines: PricedLine[] };

/** Prices a cart from the current menu, and finds what stops it from being ordered. */
export function priceCart(row: CartRow, now = new Date()): PricedCart | null {
  if (row.items.length === 0) return null;
  const { branch } = row;
  const { restaurant } = branch;
  const soldOutHere = new Set(branch.unavailableItems.map(({ foodItemId }) => foodItemId));
  const lines = row.items.map((item) => priceLine(item, soldOutHere));
  const orderable = lines.filter(({ problem }) => problem === null);
  const subtotalPaise = orderable.reduce((sum, line) => sum + line.totalPaise, 0);

  const problems: OrderProblem[] = [];
  const { hours, holidays } = toBranchDetails(branch);
  if (restaurant.status !== 'approved' || branch.deletedAt) {
    problems.push({
      code: 'RESTAURANT_UNAVAILABLE',
      message: `${restaurant.name} isn’t taking orders on Tastora any more.`,
    });
  } else if (!branch.isAcceptingOrders || !isOpenAt(hours, holidays, now)) {
    problems.push({ code: 'RESTAURANT_CLOSED', message: `${restaurant.name} is closed now.` });
  }
  if (orderable.length < lines.length) {
    problems.push({
      code: 'ITEMS_UNAVAILABLE',
      message: 'Remove the dishes that can’t be ordered.',
    });
  }
  if (subtotalPaise > MAX_SUBTOTAL_PAISE) {
    problems.push({
      code: 'ORDER_TOO_LARGE',
      message: 'This is more than one order can hold. Call the restaurant for large orders.',
    });
  }

  return {
    restaurant: { id: restaurant.id, name: restaurant.name, slug: restaurant.slug },
    branch: { id: branch.id, name: branch.name },
    lines,
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    subtotalPaise,
    couponCode: row.coupon?.code ?? null,
    problems,
  };
}

function priceLine(
  { id, foodItem, variantId, addons, quantity }: ItemRow,
  soldOutHere: Set<string>,
): PricedLine {
  const variant = foodItem.variants.find((v) => v.id === variantId);
  const chosen = foodItem.addons.filter((a) => addons.some(({ addonId }) => addonId === a.id));

  let problem: LineProblem | null = null;
  if (foodItem.deletedAt || !foodItem.isAvailable || soldOutHere.has(foodItem.id)) {
    problem = 'sold_out';
  } else if (
    (foodItem.variants.length > 0 && !variant) ||
    chosen.length < addons.length ||
    chosen.some((addon) => !addon.isAvailable)
  ) {
    problem = 'options_changed';
  }

  const unitPricePaise =
    foodItem.pricePaise +
    (variant?.priceDeltaPaise ?? 0) +
    chosen.reduce((sum, addon) => sum + addon.pricePaise, 0);
  return {
    id,
    foodItemId: foodItem.id,
    name: foodItem.name,
    foodType: foodItem.foodType,
    imageId: foodItem.imageId,
    variantName: variant?.name ?? null,
    addons: chosen.map(({ name, pricePaise }) => ({ name, pricePaise })),
    addonNames: chosen.map(({ name }) => name),
    quantity,
    unitPricePaise,
    totalPaise: unitPricePaise * quantity,
    problem,
  };
}

/** What the customer may see of a priced cart. */
export const toCart = (cart: PricedCart | null): Cart | null =>
  cart && { ...cart, lines: cart.lines.map(({ addons: _, ...line }) => line) };

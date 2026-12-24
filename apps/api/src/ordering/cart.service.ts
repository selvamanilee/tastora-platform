import { HttpStatus, Injectable } from '@nestjs/common';
import { type AddCartItemInput, MAX_LINE_QUANTITY } from '@tastora/schemas';
import type { CurrentCart, OrderProblem, Reordered } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { PrismaService } from '../database/prisma.service';
import { discoverable } from '../discovery/service-area';
import type { Prisma } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';
import { itemParts } from '../restaurants/views';
import { cartParts, type CartRow, priceCart, toCart } from './cart-view';
import { couponProblem, UNKNOWN_COUPON } from './coupon-rules';
import { CouponsService } from './coupons.service';

type Tx = Prisma.TransactionClient;

const MAX_LINES = 50;

type PastOrder = Prisma.OrderGetPayload<{ include: { items: { include: { addons: true } } } }>;

const conflict = (code: string, message: string) =>
  new ApiException(HttpStatus.CONFLICT, code, message);
const cartEmpty = { code: 'CART_EMPTY', message: 'Your cart is empty.' } as const;

/**
 * One cart per person. Its row is made on first use and never deleted, so locking it puts changes
 * and checkout in order.
 */
@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coupons: CouponsService,
  ) {}

  async get(userId: string): Promise<CurrentCart> {
    return this.view(await this.load(this.prisma, userId));
  }

  async problems(userId: string): Promise<{ problems: OrderProblem[] }> {
    const { cart } = await this.get(userId);
    return { problems: cart?.problems ?? [cartEmpty] };
  }

  async add(userId: string, input: AddCartItemInput): Promise<CurrentCart> {
    const { branchId, foodItemId, variantId, addonIds, quantity, replace } = input;
    return this.prisma.$transaction(async (tx) => {
      await this.checkChoice(tx, input);
      await tx.cart.createMany({ data: { userId, branchId }, skipDuplicates: true });
      const cart = await this.lock(tx, userId);
      if (!cart) throw notFound('Cart');

      let lines = cart.items;
      if (cart.branchId !== branchId) {
        if (lines.length > 0 && !replace) {
          const { restaurant, name } = cart.branch;
          throw conflict(
            'CART_FROM_ELSEWHERE',
            `Your cart has food from ${restaurant.name}, ${name}. One order can come from one kitchen.`,
          );
        }
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
        await tx.cart.update({ where: { id: cart.id }, data: { branchId } });
        lines = [];
      }

      // Choosing the same thing again adds to its line.
      const same = lines.find(
        (line) =>
          line.foodItemId === foodItemId &&
          line.variantId === variantId &&
          line.addons.length === addonIds.length &&
          line.addons.every(({ addonId }) => addonId && addonIds.includes(addonId)),
      );
      if ((same?.quantity ?? 0) + quantity > MAX_LINE_QUANTITY) {
        throw conflict('TOO_MANY', `Order up to ${MAX_LINE_QUANTITY} of a dish.`);
      }
      if (same) {
        await tx.cartItem.update({
          where: { id: same.id },
          data: { quantity: { increment: quantity } },
        });
      } else {
        if (lines.length >= MAX_LINES) throw conflict('TOO_MANY', 'Your cart is full.');
        await tx.cartItem.create({
          data: {
            cartId: cart.id,
            foodItemId,
            variantId,
            quantity,
            addons: { create: addonIds.map((addonId) => ({ addonId })) },
          },
        });
      }
      return this.view(await this.load(tx, userId));
    });
  }

  /**
   * Fills the cart with what was ordered before, at today's prices. Dishes are found by id, and
   * their options by name. What is not on the menu any more is named in `missing`.
   */
  async refill(userId: string, order: PastOrder, replace: boolean): Promise<Reordered> {
    const { branchId, items } = order;
    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.restaurantBranch.findFirst({
        where: { id: branchId, deletedAt: null, restaurant: discoverable },
        select: { restaurantId: true },
      });
      if (!branch) {
        throw conflict('RESTAURANT_UNAVAILABLE', 'This restaurant isn’t on Tastora any more.');
      }
      await tx.cart.createMany({ data: { userId, branchId }, skipDuplicates: true });
      const cart = await this.lock(tx, userId);
      if (!cart) throw notFound('Cart');
      if (cart.items.length > 0 && !replace) {
        throw conflict('CART_NOT_EMPTY', 'Your cart already has food in it.');
      }

      const menu = await tx.foodItem.findMany({
        where: {
          id: { in: items.map(({ foodItemId }) => foodItemId) },
          restaurantId: branch.restaurantId,
          deletedAt: null,
          isAvailable: true,
          unavailableAt: { none: { branchId } },
        },
        include: itemParts,
      });
      const missing = new Set<string>();
      const lines: {
        foodItemId: string;
        variantId: string | null;
        addonIds: string[];
        quantity: number;
      }[] = [];
      for (const { foodItemId, name, variantName, addons, quantity } of items) {
        const dish = menu.find(({ id }) => id === foodItemId);
        const variant = dish?.variants.find((option) => option.name === variantName);
        const addonIds = addons.map(
          (addon) => dish?.addons.find((a) => a.name === addon.name && a.isAvailable)?.id,
        );
        const variantFits = dish?.variants.length ? variant : variantName === null;
        if (!dish || !variantFits || !addonIds.every((id) => id !== undefined)) missing.add(name);
        else lines.push({ foodItemId, variantId: variant?.id ?? null, addonIds, quantity });
      }
      if (lines.length === 0) {
        throw conflict('NOTHING_TO_REORDER', 'None of these dishes can be ordered right now.');
      }

      await this.empty(tx, cart.id);
      await tx.cart.update({ where: { id: cart.id }, data: { branchId } });
      for (const { addonIds, ...line } of lines) {
        await tx.cartItem.create({
          data: {
            ...line,
            cartId: cart.id,
            addons: { create: addonIds.map((addonId) => ({ addonId })) },
          },
        });
      }
      const { cart: filled } = this.view(await this.load(tx, userId));
      return { cart: filled!, missing: [...missing] };
    });
  }

  setQuantity(userId: string, itemId: string, quantity: number): Promise<CurrentCart> {
    return this.change(userId, async (tx, cartId) => {
      const where = { id: itemId, cartId };
      const { count } = await tx.cartItem.updateMany({ where, data: { quantity } });
      if (!count) throw notFound('Cart item');
    });
  }

  removeItem(userId: string, itemId: string): Promise<CurrentCart> {
    // Removing what is already gone is what was wanted.
    return this.change(userId, (tx, cartId) =>
      tx.cartItem.deleteMany({ where: { id: itemId, cartId } }),
    );
  }

  clear(userId: string): Promise<CurrentCart> {
    return this.change(userId, (tx, cartId) => this.empty(tx, cartId));
  }

  /** Refused with the reason, unless it gives a discount on this cart now. */
  async applyCoupon(userId: string, code: string): Promise<CurrentCart> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lock(tx, userId);
      const cart = row && priceCart(row);
      if (!cart) throw conflict(cartEmpty.code, cartEmpty.message);
      const coupon = await tx.coupon.findUnique({ where: { code } });
      const problem = coupon
        ? couponProblem(coupon, {
            now: new Date(),
            subtotalPaise: cart.subtotalPaise,
            used: await this.coupons.use(tx, coupon.id, userId),
          })
        : UNKNOWN_COUPON;
      if (!coupon || problem) throw conflict('COUPON_REJECTED', problem ?? UNKNOWN_COUPON);
      await tx.cart.update({ where: { id: row.id }, data: { couponId: coupon.id } });
      return { cart: toCart({ ...cart, couponCode: coupon.code }) };
    });
  }

  removeCoupon(userId: string): Promise<CurrentCart> {
    return this.change(userId, (tx, cartId) =>
      tx.cart.update({ where: { id: cartId }, data: { couponId: null } }),
    );
  }

  load(tx: Tx, userId: string): Promise<CartRow | null> {
    return tx.cart.findUnique({ where: { userId }, include: cartParts });
  }

  /** Reads the cart and holds it until the transaction ends. */
  async lock(tx: Tx, userId: string): Promise<CartRow | null> {
    await tx.$queryRaw`SELECT 1 FROM carts WHERE user_id = ${userId}::uuid FOR UPDATE`;
    return this.load(tx, userId);
  }

  async empty(tx: Tx, cartId: string): Promise<void> {
    await tx.cartItem.deleteMany({ where: { cartId } });
    await tx.cart.update({ where: { id: cartId }, data: { couponId: null } });
  }

  private view = (row: CartRow | null): CurrentCart => ({ cart: row && toCart(priceCart(row)) });

  private async change(
    userId: string,
    work: (tx: Tx, cartId: string) => Promise<unknown>,
  ): Promise<CurrentCart> {
    return this.prisma.$transaction(async (tx) => {
      const cart = await this.lock(tx, userId);
      if (!cart) throw notFound('Cart');
      await work(tx, cart.id);
      return this.view(await this.load(tx, userId));
    });
  }

  /** The dish has to be on this branch's menu now, with these options. */
  private async checkChoice(tx: Tx, input: AddCartItemInput): Promise<void> {
    const { branchId, foodItemId, variantId, addonIds } = input;
    const branch = await tx.restaurantBranch.findFirst({
      where: { id: branchId, deletedAt: null, restaurant: discoverable },
      select: { restaurantId: true },
    });
    if (!branch) throw notFound('Restaurant');
    const item = await tx.foodItem.findFirst({
      where: { id: foodItemId, restaurantId: branch.restaurantId, deletedAt: null },
      include: { ...itemParts, unavailableAt: { where: { branchId } } },
    });
    if (!item) throw notFound('Menu item');
    if (!item.isAvailable || item.unavailableAt.length > 0) {
      throw conflict('ITEM_UNAVAILABLE', `${item.name} is sold out.`);
    }
    const variantFits = item.variants.length
      ? item.variants.some(({ id }) => id === variantId)
      : variantId === null;
    const available = new Set(item.addons.filter((a) => a.isAvailable).map(({ id }) => id));
    if (!variantFits || !addonIds.every((id) => available.has(id))) {
      throw conflict('OPTIONS_CHANGED', `The options for ${item.name} changed. Choose again.`);
    }
  }
}

import { HttpStatus, Injectable } from '@nestjs/common';
import { type CheckoutInput, formatPaise } from '@tastora/schemas';
import type { Charges, CurrentUser, Order, Quote } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { PrismaService } from '../database/prisma.service';
import type { Address, Prisma } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';
import { type CartRow, priceCart, type PricedCart } from './cart-view';
import { CartService } from './cart.service';
import { ChargesService } from './charges.service';
import { couponDiscount, couponProblem } from './coupon-rules';
import { CouponsService } from './coupons.service';
import { metersBetween } from './distance';
import { priceOrder } from './pricing';

type Tx = Prisma.TransactionClient;

const orderParts = {
  items: {
    orderBy: { position: 'asc' },
    include: { addons: { orderBy: { position: 'asc' } } },
  },
} satisfies Prisma.OrderInclude;

const conflict = (code: string, message: string) =>
  new ApiException(HttpStatus.CONFLICT, code, message);

/** The only place where an order gets its price. */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly carts: CartService,
    private readonly coupons: CouponsService,
    private readonly charges: ChargesService,
  ) {}

  async quote(userId: string, addressId: string): Promise<Quote> {
    const { quote } = await this.prepare(
      this.prisma,
      userId,
      addressId,
      await this.carts.load(this.prisma, userId),
    );
    return quote;
  }

  /**
   * Turns the cart into an order. The cart is locked first, so of several requests at once only one
   * finds it full. A repeated key gets the order it made before.
   */
  async checkout(user: CurrentUser, input: CheckoutInput): Promise<Order> {
    return this.prisma.$transaction(async (tx) => {
      const cartRow = await this.carts.lock(tx, user.id);
      const { idempotencyKey } = input;
      const existing = await tx.order.findUnique({
        where: { customerId_idempotencyKey: { customerId: user.id, idempotencyKey } },
        include: orderParts,
      });
      if (existing) return toOrder(existing);

      if (!user.phone) {
        throw new ApiException(
          HttpStatus.FORBIDDEN,
          'PHONE_REQUIRED',
          'Add a mobile number, so the restaurant and delivery partner can reach you.',
        );
      }
      // Held so that two customers cannot both take its last use.
      if (cartRow?.couponId) {
        await tx.$queryRaw`SELECT 1 FROM coupons WHERE id = ${cartRow.couponId}::uuid FOR UPDATE`;
      }
      const { quote, cart, address, charges } = await this.prepare(
        tx,
        user.id,
        input.addressId,
        cartRow,
      );
      const [problem] = quote.problems;
      if (problem) throw conflict(problem.code, problem.message);
      const { bill, coupon } = quote;
      if (!bill || !cartRow) throw conflict('CART_EMPTY', 'Your cart is empty.');
      if (bill.totalPaise !== input.expectedTotalPaise) {
        throw conflict(
          'PRICE_CHANGED',
          `The total is now ${formatPaise(bill.totalPaise)}. Check the bill, then order again.`,
        );
      }

      const usedCoupon = coupon && !coupon.problem ? coupon.code : null;
      const { unit, street, landmark, city, state, pincode, latitude, longitude } = address;
      const order = await tx.order.create({
        data: {
          customerId: user.id,
          branchId: cart.branch.id,
          idempotencyKey,
          restaurantName: cart.restaurant.name,
          branchName: cart.branch.name,
          contactName: user.name,
          contactPhone: user.phone,
          ...{ unit, street, landmark, city, state, pincode, latitude, longitude },
          instructions: input.instructions,
          distanceMeters: quote.distanceMeters,
          ...bill,
          foodTaxBasisPoints: charges.foodTaxBasisPoints,
          serviceTaxBasisPoints: charges.serviceTaxBasisPoints,
          couponCode: usedCoupon,
          ...(usedCoupon &&
            cartRow.couponId && { redemption: { create: { couponId: cartRow.couponId } } }),
          items: {
            create: cart.lines.map((line, position) => ({
              position,
              foodItemId: line.foodItemId,
              name: line.name,
              foodType: line.foodType,
              variantName: line.variantName,
              quantity: line.quantity,
              unitPricePaise: line.unitPricePaise,
              totalPaise: line.totalPaise,
              addons: { create: line.addons.map((addon, i) => ({ ...addon, position: i })) },
            })),
          },
        },
        include: orderParts,
      });
      await this.carts.empty(tx, cartRow.id);
      return toOrder(order);
    });
  }

  async getOrder(customerId: string, id: string): Promise<Order> {
    const order = await this.prisma.order.findFirst({
      where: { id, customerId },
      include: orderParts,
    });
    if (!order) throw notFound('Order');
    return toOrder(order);
  }

  /** Prices the cart for one address, from what the database says now. */
  private async prepare(
    tx: Tx,
    userId: string,
    addressId: string,
    row: CartRow | null,
  ): Promise<{ quote: Quote; cart: PricedCart; address: Address; charges: Charges }> {
    const cart = row && priceCart(row);
    if (!cart) throw conflict('CART_EMPTY', 'Your cart is empty.');
    const address = await tx.address.findFirst({ where: { id: addressId, userId } });
    if (!address) throw notFound('Address');
    const charges = await this.charges.get(tx);

    const { branch, coupon } = row;
    const { subtotalPaise } = cart;
    const meters = metersBetween(branch, address);
    const problems = [...cart.problems];
    if (meters > branch.deliveryRadiusMeters) {
      problems.push({
        code: 'OUT_OF_RANGE',
        message: `${cart.restaurant.name} doesn’t deliver to this address.`,
      });
    }

    const rejected = coupon
      ? couponProblem(coupon, {
          now: new Date(),
          subtotalPaise,
          used: await this.coupons.use(tx, coupon.id, userId),
        })
      : null;
    const distanceMeters = Math.round(meters);
    const canPrice = !problems.some(
      ({ code }) => code === 'OUT_OF_RANGE' || code === 'ORDER_TOO_LARGE',
    );
    const bill = canPrice
      ? priceOrder({
          subtotalPaise,
          discountPaise: coupon && !rejected ? couponDiscount(coupon, subtotalPaise) : 0,
          packagingFeePaise: branch.packagingFeePaise,
          distanceMeters,
          charges,
        })
      : null;
    return {
      quote: {
        bill,
        distanceMeters,
        coupon: coupon && { code: coupon.code, problem: rejected },
        problems,
      },
      cart,
      address,
      charges,
    };
  }
}

const toOrder = (row: Prisma.OrderGetPayload<{ include: typeof orderParts }>): Order => ({
  id: row.id,
  status: row.status,
  createdAt: row.createdAt.toISOString(),
  restaurantName: row.restaurantName,
  branchName: row.branchName,
  contactName: row.contactName,
  contactPhone: row.contactPhone,
  address: {
    unit: row.unit,
    street: row.street,
    landmark: row.landmark,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
  },
  instructions: row.instructions,
  lines: row.items.map((item) => ({
    name: item.name,
    foodType: item.foodType,
    variantName: item.variantName,
    addonNames: item.addons.map(({ name }) => name),
    quantity: item.quantity,
    totalPaise: item.totalPaise,
  })),
  couponCode: row.couponCode,
  bill: {
    subtotalPaise: row.subtotalPaise,
    discountPaise: row.discountPaise,
    packagingFeePaise: row.packagingFeePaise,
    deliveryFeePaise: row.deliveryFeePaise,
    platformFeePaise: row.platformFeePaise,
    foodTaxPaise: row.foodTaxPaise,
    serviceTaxPaise: row.serviceTaxPaise,
    totalPaise: row.totalPaise,
  },
});

import { HttpStatus, Injectable } from '@nestjs/common';
import { type CheckoutInput, formatPaise, metersBetween } from '@tastora/schemas';
import type { Charges, CurrentUser, Order, Quote } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { PrismaService } from '../database/prisma.service';
import type { Address, Prisma } from '../generated/prisma/client';
import { notFound } from '../restaurants/restaurant-access.service';
import { type CartRow, priceCart, type PricedCart } from './cart-view';
import { CartService } from './cart.service';
import { ChargesService } from './charges.service';
import { CommissionService } from './commission.service';
import { couponDiscount, couponProblem } from './coupon-rules';
import { CouponsService } from './coupons.service';
import { OrderStatusService } from './order-status.service';
import { OrderViewsService } from './order-views.service';
import { priceOrder } from './pricing';

type Tx = Prisma.TransactionClient;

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
    private readonly views: OrderViewsService,
    private readonly status: OrderStatusService,
    private readonly commission: CommissionService,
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
        select: { id: true },
      });
      if (existing) return this.views.get(user.id, existing.id, tx);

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
          commissionBasisPoints: await this.commission.rateFor(tx, cart.restaurant.id),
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
      });
      await this.status.begin(tx, order);
      // There is nothing to wait for when a coupon covers everything.
      if (bill.totalPaise === 0) {
        await this.status.move(tx, { orderId: order.id, to: 'placed', actor: 'system' });
      }
      await this.carts.empty(tx, cartRow.id);
      return this.views.get(user.id, order.id, tx);
    });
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

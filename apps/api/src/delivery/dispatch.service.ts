import { randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { EARTH_DIAMETER_METERS, formatPaise } from '@tastora/schemas';
import { RedisService } from '../cache/redis.service';
import { RepeatedJobs } from '../common/repeated-jobs';
import { ENV, type Env } from '../config/config.module';
import { PrismaService } from '../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AssignmentsService } from '../ordering/assignments.service';
import { lockOrder } from '../ordering/order-status.service';
import { lockPartner } from './partner-access';
import { DeliveryPayService, tripPay } from './pay.service';

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const DAY_MS = 24 * 60 * MINUTE_MS;

const EVERY_MS = 10 * SECOND_MS;
/** To answer an offer. */
const ANSWER_WITHIN_MS = 45 * SECOND_MS;
/** Partners are asked this long before the food is due, so that they arrive as it is ready. */
const AHEAD_MS = 15 * MINUTE_MS;
/** Farther away, and the food would wait too long. */
const REACH_METERS = 8000;
/** An older location says nothing about where a partner is. */
const LOCATED_WITHIN_MS = 3 * MINUTE_MS;
/** Before the same person is asked again about the same order. */
const ASK_AGAIN_MS = 10 * MINUTE_MS;
const MISSES_ALLOWED = 3;
const SILENT_AFTER_MS = 10 * MINUTE_MS;
/** To collect an order that is ready. Then someone else gets the chance. */
const COLLECT_WITHIN_MS = 45 * MINUTE_MS;
const KEEP_TRAIL_MS = 7 * DAY_MS;
const BATCH = 50;

const ago = (ms: number) => new Date(Date.now() - ms);

/** Finds a delivery partner for each order: one at a time, the nearest first. */
@Injectable()
export class DispatchService extends RepeatedJobs {
  constructor(
    @Inject(ENV) env: Env,
    redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly pay: DeliveryPayService,
    private readonly notifications: NotificationsService,
    private readonly assignments: AssignmentsService,
  ) {
    super('dispatch', { env, redis }, EVERY_MS);
  }

  protected steps() {
    return {
      'Unanswered offers': () => this.expireOffers(),
      'Partners out of touch': () => this.dropSilent(),
      'New offers': () => this.offer(),
      'Old locations': () => this.forgetLocations(),
    };
  }

  private async expireOffers(): Promise<void> {
    const late = await this.prisma.deliveryAssignment.findMany({
      where: { status: 'offered', expiresAt: { lt: new Date() } },
      select: { id: true, partnerId: true, orderId: true },
    });
    for (const { id, partnerId, orderId } of late) {
      await this.prisma.$transaction(async (tx) => {
        const partner = await lockPartner(tx, partnerId);
        const ended = await this.assignments.end(tx, { id, status: 'offered' }, 'expired');
        // Answered at the last moment.
        if (ended.length === 0) return;
        const missedOffers = partner.missedOffers + 1;
        const isAway = missedOffers >= MISSES_ALLOWED;
        await tx.deliveryPartner.update({
          where: { id: partnerId },
          data: { missedOffers, ...(isAway && { isOnline: false }) },
        });
        if (!isAway || !partner.isOnline) return;
        await this.notifications.add(
          tx,
          'delivery_offline',
          { count: String(missedOffers) },
          { userId: partner.userId, audience: 'delivery' },
          { orderId },
        );
      });
    }
  }

  /** The app reports a location all the time. Without one, it is closed or has no connection. */
  private async dropSilent(): Promise<void> {
    const silent = { updatedAt: { lt: ago(SILENT_AFTER_MS) } };
    const isLost = {
      status: 'accepted' as const,
      OR: [
        { partner: silent, acceptedAt: { lt: ago(SILENT_AFTER_MS) } },
        { order: { status: 'ready' as const }, acceptedAt: { lt: ago(COLLECT_WITHIN_MS) } },
      ],
    };
    await this.prisma.$transaction((tx) => this.assignments.end(tx, isLost, 'released'));
    // Last, because it counts as a sign of life.
    await this.prisma.deliveryPartner.updateMany({
      where: { ...silent, isOnline: true },
      data: { isOnline: false },
    });
  }

  private async offer(): Promise<void> {
    const pay = await this.pay.get();
    // Two orders can have the same nearest partner. The next round finds someone else for one.
    for (let offered = 1; offered > 0;) {
      offered = 0;
      for (const match of await this.match()) {
        const isOffered = await this.prisma.$transaction(async (tx) => {
          const { orderId, partnerId } = match;
          await lockOrder(tx, orderId);
          const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
          const partner = await lockPartner(tx, partnerId);
          // Either may have changed since they were matched.
          if (order.status !== 'preparing' && order.status !== 'ready') return false;
          if (partner.status !== 'approved' || !partner.isOnline) return false;
          const payPaise = tripPay(order.distanceMeters, pay);
          const [offer] = await tx.deliveryAssignment.createManyAndReturn({
            data: {
              orderId,
              partnerId,
              payPaise,
              code: String(randomInt(10_000)).padStart(4, '0'),
              expiresAt: new Date(Date.now() + ANSWER_WITHIN_MS),
            },
            // The database allows one open assignment for each order and each partner.
            skipDuplicates: true,
          });
          if (!offer) return false;
          await this.assignments.announceOffer(tx, offer.id);
          await this.notifications.add(
            tx,
            'delivery_offer',
            { restaurant: order.restaurantName, pay: formatPaise(payPaise) },
            { userId: partner.userId, audience: 'delivery' },
            { orderId },
          );
          return true;
        });
        if (isOffered) offered++;
      }
    }
  }

  /** The nearest free partner for each order that has nobody and can have somebody. */
  private match(): Promise<{ orderId: string; partnerId: string }[]> {
    return this.prisma.$queryRaw`
      SELECT o.id AS "orderId", nearest.id AS "partnerId"
      FROM orders o
      JOIN restaurant_branches b ON b.id = o.branch_id
      JOIN restaurants r ON r.id = b.restaurant_id
      CROSS JOIN LATERAL (
        SELECT candidate.id FROM (
          SELECT p.id, ${EARTH_DIAMETER_METERS}::float8 * asin(sqrt(least(1,
            power(sin(radians(p.latitude - b.latitude) / 2), 2) +
            cos(radians(b.latitude)) * cos(radians(p.latitude)) *
              power(sin(radians(p.longitude - b.longitude) / 2), 2)))) AS distance
          FROM delivery_partners p
          JOIN users u ON u.id = p.user_id
          WHERE p.is_online AND p.status = 'approved' AND u.status = 'active'
            AND p.latitude IS NOT NULL AND p.located_at > ${ago(LOCATED_WITHIN_MS)}
            -- Nobody confirms the delivery of their own order.
            AND p.user_id NOT IN (o.customer_id, r.owner_id)
            AND NOT EXISTS (
              SELECT 1 FROM delivery_assignments a
              WHERE a.partner_id = p.id AND (
                a.status IN ('offered', 'accepted', 'picked_up')
                OR (a.order_id = o.id AND a.ended_at > ${ago(ASK_AGAIN_MS)})
              )
            )
        ) AS candidate
        WHERE candidate.distance <= ${REACH_METERS}
        ORDER BY candidate.distance, candidate.id
        LIMIT 1
      ) AS nearest
      WHERE (o.status = 'ready'
          OR (o.status = 'preparing' AND o.ready_by < ${new Date(Date.now() + AHEAD_MS)}))
        AND NOT EXISTS (
          SELECT 1 FROM delivery_assignments a
          WHERE a.order_id = o.id AND a.status IN ('offered', 'accepted', 'picked_up')
        )
      ORDER BY o.ready_by, o.id
      LIMIT ${BATCH}`;
  }

  private async forgetLocations(): Promise<void> {
    await this.prisma.deliveryPartner.updateMany({
      where: {
        isOnline: false,
        locatedAt: { not: null },
        assignments: { none: { status: { in: ['accepted', 'picked_up'] } } },
      },
      data: { latitude: null, longitude: null, locatedAt: null },
    });
    await this.prisma.deliveryLocation.deleteMany({ where: { at: { lt: ago(KEEP_TRAIL_MS) } } });
  }
}

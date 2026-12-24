import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type DeliveryHistoryQuery,
  type RiderLocationInput,
  metersBetween,
} from '@tastora/schemas';
import type {
  CurrentJob,
  DeliveryRecord,
  Earned,
  Earnings,
  Page,
  UndeliveredReason,
} from '@tastora/types';
import { AttemptLimiter } from '../auth/attempt-limiter.service';
import { ApiException } from '../common/api-exception';
import { dayInIndia, startOfDay } from '../common/india';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { AssignmentsService } from '../ordering/assignments.service';
import { lockOrder, OrderStatusService } from '../ordering/order-status.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { notFound } from '../restaurants/restaurant-access.service';
import { PartnerAccountsService } from './accounts.service';
import { jobParts, toJob } from './job-view';
import { lockPartner, partnerOf } from './partner-access';

type Tx = Prisma.TransactionClient;
type Assignment = Prisma.DeliveryAssignmentGetPayload<{ include: { order: true; partner: true } }>;

const DAY_MS = 24 * 60 * 60_000;
const OVER = ['delivered', 'undelivered'] as const;
/** Phones are often a street off. */
const AT_THE_DOOR_METERS = 500;
const RECENT_MS = 2 * 60_000;
const codeTries = (id: string) => [{ key: `delivery-code:${id}`, max: 5, windowSeconds: 15 * 60 }];

const conflict = (code: string, message: string) =>
  new ApiException(HttpStatus.CONFLICT, code, message);

/** What a delivery partner does with their own jobs. Anyone else's read as not found. */
@Injectable()
export class DeliveryJobsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly status: OrderStatusService,
    private readonly assignments: AssignmentsService,
    private readonly limiter: AttemptLimiter,
    private readonly realtime: RealtimeGateway,
    private readonly accounts: PartnerAccountsService,
  ) {}

  async current(userId: string): Promise<CurrentJob> {
    const { id } = await partnerOf(this.prisma, userId);
    const row = await this.prisma.deliveryAssignment.findFirst({
      where: {
        partnerId: id,
        OR: [
          { status: 'offered', expiresAt: { gt: new Date() } },
          { status: { in: ['accepted', 'picked_up'] } },
        ],
      },
      include: jobParts,
    });
    return { job: row && toJob(row) };
  }

  /** Doing any of the steps below twice changes nothing, so a repeated press is harmless. */
  async accept(userId: string, id: string): Promise<CurrentJob> {
    await this.change(userId, id, async (tx, job) => {
      if (job.status === 'accepted') return;
      const partner = await lockPartner(tx, job.partnerId);
      const at = new Date();
      const { count } = await tx.deliveryAssignment.updateMany({
        where: { id, status: 'offered', expiresAt: { gt: at } },
        data: { status: 'accepted', acceptedAt: at },
      });
      if (!count || partner.status !== 'approved') {
        throw conflict('OFFER_GONE', 'This offer is over. We’ll send you the next one.');
      }
      await tx.deliveryPartner.update({ where: { id: partner.id }, data: { missedOffers: 0 } });
      await this.assignments.announceAcceptance(tx, id);
    });
    return this.current(userId);
  }

  /** Turns down an offer, or gives up a job that was not collected yet. */
  async reject(userId: string, id: string): Promise<CurrentJob> {
    await this.change(userId, id, async (tx, { status }) => {
      if (status === 'picked_up') {
        throw conflict(
          'ALREADY_COLLECTED',
          'You have this order. Deliver it, or report a problem.',
        );
      }
      if (status !== 'offered' && status !== 'accepted') return;
      await this.assignments.end(
        tx,
        { id, status },
        status === 'offered' ? 'declined' : 'released',
      );
    });
    return this.current(userId);
  }

  async pickUp(userId: string, id: string): Promise<CurrentJob> {
    await this.change(userId, id, async (tx, { status, order }) => {
      if (status === 'picked_up') return;
      if (status !== 'accepted') throw notYours();
      if (order.status === 'preparing') {
        throw conflict('NOT_READY', 'The restaurant hasn’t marked this order as ready yet.');
      }
      await this.advance(tx, id, 'accepted', { status: 'picked_up', pickedUpAt: new Date() });
      await this.status.move(tx, {
        orderId: order.id,
        to: 'picked_up',
        actor: 'rider',
        actorId: userId,
      });
    });
    return this.current(userId);
  }

  /** The customer's code proves that the food reached them, and any cash changed hands with it. */
  async complete(userId: string, id: string, code: string): Promise<CurrentJob> {
    await this.findOwn(this.prisma, userId, id);
    await this.limiter.consume(codeTries(id));
    const orderId = await this.change(userId, id, async (tx, job) => {
      if (job.status === 'delivered') return;
      if (job.status !== 'picked_up') throw notCollected();
      if (job.code !== code) {
        throw new ApiException(
          HttpStatus.BAD_REQUEST,
          'WRONG_CODE',
          'That isn’t the customer’s code. Ask them to read it again.',
        );
      }
      const at = new Date();
      const cash = await tx.payment.findFirst({
        where: { orderId: job.orderId, provider: 'cash', status: 'pending' },
      });
      if (cash) {
        await tx.payment.update({ where: { id: cash.id }, data: { status: 'paid', paidAt: at } });
      }
      await this.advance(tx, id, 'picked_up', {
        status: 'delivered',
        endedAt: at,
        earnedPaise: job.payPaise,
        collectedPaise: cash?.amountPaise ?? 0,
      });
      await this.status.move(tx, {
        orderId: job.orderId,
        to: 'delivered',
        actor: 'rider',
        actorId: userId,
      });
    });
    await this.limiter.reset(codeTries(id));
    this.realtime.stopTracking(orderId);
    return this.current(userId);
  }

  /**
   * The order was collected but cannot be handed over. A trip to the door is paid. One that ended
   * earlier is not, and staff see its reason in the order's history.
   */
  async fail(userId: string, id: string, reason: UndeliveredReason): Promise<CurrentJob> {
    const orderId = await this.change(userId, id, async (tx, job) => {
      if (job.status === 'undelivered') return;
      if (job.status !== 'picked_up') throw notCollected();
      if (reason !== 'other' && !isAtTheDoor(job)) {
        throw conflict(
          'NOT_THERE_YET',
          'Go to the customer’s address first, with your location switched on.',
        );
      }
      await tx.payment.updateMany({
        where: { orderId: job.orderId, status: 'pending' },
        data: { status: 'cancelled' },
      });
      await this.advance(tx, id, 'picked_up', {
        status: 'undelivered',
        endedAt: new Date(),
        earnedPaise: reason === 'other' ? 0 : job.payPaise,
      });
      await this.status.move(tx, {
        orderId: job.orderId,
        to: 'undelivered',
        actor: 'rider',
        actorId: userId,
        reason,
      });
    });
    this.realtime.stopTracking(orderId);
    return this.current(userId);
  }

  /** Kept only while the partner wants work or has some, and shared only on the way to a customer. */
  async locate(userId: string, point: RiderLocationInput): Promise<void> {
    const { id } = await partnerOf(this.prisma, userId);
    const at = new Date();
    const { count } = await this.prisma.deliveryPartner.updateMany({
      where: {
        id,
        OR: [
          { isOnline: true },
          { assignments: { some: { status: { in: ['accepted', 'picked_up'] } } } },
        ],
      },
      data: { ...point, locatedAt: at },
    });
    if (!count) return;
    const job = await this.prisma.deliveryAssignment.findFirst({
      where: { partnerId: id, status: 'picked_up' },
    });
    if (!job) return;
    await this.prisma.deliveryLocation.create({ data: { assignmentId: job.id, ...point, at } });
    this.realtime.sendLocation(job.orderId, { ...point, at: at.toISOString() });
  }

  async history(
    userId: string,
    { page, pageSize }: DeliveryHistoryQuery,
  ): Promise<Page<DeliveryRecord>> {
    const { id } = await partnerOf(this.prisma, userId);
    const where = { partnerId: id, status: { in: [...OVER] } };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.deliveryAssignment.findMany({
        where,
        include: { order: true },
        orderBy: [{ endedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.deliveryAssignment.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        orderNumber: row.order.number,
        restaurantName: row.order.restaurantName,
        branchName: row.order.branchName,
        status: row.status as (typeof OVER)[number],
        endedAt: row.endedAt!.toISOString(),
        distanceMeters: row.order.distanceMeters,
        payPaise: row.earnedPaise,
        collectedPaise: row.collectedPaise,
      })),
      page,
      pageSize,
      total,
    };
  }

  async earnings(userId: string): Promise<Earnings> {
    const { id } = await partnerOf(this.prisma, userId);
    const today = startOfDay(dayInIndia(new Date()));
    return {
      today: await this.earned(id, today),
      thisWeek: await this.earned(id, startOfWeek(today)),
      allTime: await this.earned(id),
      account: await this.accounts.get(id),
    };
  }

  async earned(partnerId: string, since?: Date): Promise<Earned> {
    const where = {
      partnerId,
      status: { in: [...OVER] },
      ...(since && { endedAt: { gte: since } }),
    };
    const [{ _sum }, deliveries] = await this.prisma.$transaction([
      this.prisma.deliveryAssignment.aggregate({
        where,
        _sum: { earnedPaise: true, collectedPaise: true },
      }),
      this.prisma.deliveryAssignment.count({ where: { ...where, status: 'delivered' } }),
    ]);
    return {
      payPaise: _sum.earnedPaise ?? 0,
      deliveries,
      collectedPaise: _sum.collectedPaise ?? 0,
    };
  }

  /** Runs `work` with the order held, on the state that the job then has. Resolves to the order. */
  private async change(
    userId: string,
    id: string,
    work: (tx: Tx, job: Assignment) => Promise<void>,
  ): Promise<string> {
    const { orderId } = await this.findOwn(this.prisma, userId, id);
    await this.prisma.$transaction(async (tx) => {
      await lockOrder(tx, orderId);
      await work(tx, await this.findOwn(tx, userId, id));
    });
    return orderId;
  }

  private async findOwn(tx: Tx, userId: string, id: string): Promise<Assignment> {
    const job = await tx.deliveryAssignment.findFirst({
      where: { id, partner: { userId } },
      include: { order: true, partner: true },
    });
    if (!job) throw notFound('Job');
    return job;
  }

  /** Dispatch and staff can take a job away without holding the order, so the status is a guard. */
  private async advance(
    tx: Tx,
    id: string,
    from: 'accepted' | 'picked_up',
    data: Prisma.DeliveryAssignmentUpdateManyMutationInput,
  ): Promise<void> {
    const { count } = await tx.deliveryAssignment.updateMany({ where: { id, status: from }, data });
    if (!count) throw notYours();
  }
}

const notYours = () => conflict('JOB_GONE', 'This job isn’t yours any more.');
const notCollected = () =>
  conflict('NOT_COLLECTED', 'Collect this order from the restaurant first.');

function isAtTheDoor({ order, partner: { latitude, longitude, locatedAt } }: Assignment): boolean {
  if (latitude === null || longitude === null || !locatedAt) return false;
  if (locatedAt.getTime() < Date.now() - RECENT_MS) return false;
  return metersBetween(order, { latitude, longitude }) <= AT_THE_DOOR_METERS;
}

/** Monday, given a midnight in India. */
export function startOfWeek(today: Date): Date {
  const day = new Date(`${dayInIndia(today)}T00:00:00Z`).getUTCDay();
  return new Date(today.getTime() - ((day + 6) % 7) * DAY_MS);
}

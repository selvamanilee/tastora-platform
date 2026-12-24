import { Injectable } from '@nestjs/common';
import type { Tracking } from '@tastora/types';
import { PrismaService } from '../database/prisma.service';
import { taken, toRider } from '../delivery/views';
import { notFound } from '../restaurants/restaurant-access.service';

/** Where an order is, for its customer only. */
@Injectable()
export class TrackingService {
  constructor(private readonly prisma: PrismaService) {}

  async get(customerId: string, orderId: string): Promise<Tracking> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, customerId },
      include: { branch: true, deliveries: taken },
    });
    if (!order) throw notFound('Order');
    // At most one: whoever gave the job up is left out.
    const job = order.deliveries[0];
    const onTheWay = job?.status === 'picked_up' ? job : null;
    const { latitude, longitude, locatedAt } = onTheWay?.partner ?? {};
    return {
      status: order.status,
      rider: job ? { ...toRider(job), phone: onTheWay ? onTheWay.partner.user.phone : null } : null,
      code: onTheWay?.code ?? null,
      location:
        latitude != null && longitude != null && locatedAt && locatedAt >= onTheWay!.pickedUpAt!
          ? { latitude, longitude, at: locatedAt.toISOString() }
          : null,
      restaurant: { latitude: order.branch.latitude, longitude: order.branch.longitude },
      destination: { latitude: order.latitude, longitude: order.longitude },
    };
  }
}

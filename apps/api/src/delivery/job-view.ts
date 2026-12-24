import type { DeliveryJob } from '@tastora/types';
import type { Prisma } from '../generated/prisma/client';

export const jobParts = {
  order: {
    include: {
      branch: true,
      payments: true,
      items: { orderBy: { position: 'asc' }, select: { name: true, quantity: true } },
    },
  },
} satisfies Prisma.DeliveryAssignmentInclude;
type JobRow = Prisma.DeliveryAssignmentGetPayload<{ include: typeof jobParts }>;

/**
 * Says no more about the customer than each step needs: the area to decide, the address to plan
 * the way, and the phone number once there is something to call about.
 */
export function toJob({ order, ...job }: JobRow): DeliveryJob {
  const { branch } = order;
  const cash = order.payments.find((p) => p.provider === 'cash' && p.status === 'pending');
  const area = `${order.city} ${order.pincode}`;
  return {
    id: job.id,
    status: job.status as DeliveryJob['status'],
    expiresAt: job.status === 'offered' ? job.expiresAt.toISOString() : null,
    orderNumber: order.number,
    orderStatus: order.status,
    readyBy: order.readyBy?.toISOString() ?? null,
    payPaise: job.payPaise,
    distanceMeters: order.distanceMeters,
    collectPaise: cash?.amountPaise ?? 0,
    dishes: order.items,
    restaurant: {
      name: order.restaurantName,
      branchName: order.branchName,
      phone: branch.phone,
      address: `${branch.addressLine}, ${branch.city} ${branch.pincode}`,
      latitude: branch.latitude,
      longitude: branch.longitude,
    },
    area,
    customer:
      job.status === 'offered'
        ? null
        : {
            name: order.contactName,
            address: [order.unit, order.street, order.landmark, area].filter(Boolean).join(', '),
            latitude: order.latitude,
            longitude: order.longitude,
            instructions: order.instructions,
            phone: job.status === 'picked_up' ? order.contactPhone : null,
          },
  };
}

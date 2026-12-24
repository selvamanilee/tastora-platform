import {
  type DeliveryDocumentType,
  type OwnDeliveryPartner,
  requiredDocuments,
  type Rider,
} from '@tastora/types';
import type { DeliveryStatus, Prisma } from '../generated/prisma/client';

export const partnerParts = {
  documents: { orderBy: { type: 'asc' } },
} satisfies Prisma.DeliveryPartnerInclude;
type PartnerRow = Prisma.DeliveryPartnerGetPayload<{ include: typeof partnerParts }>;

export function missingDocuments({ vehicle, documents }: PartnerRow): DeliveryDocumentType[] {
  const usable = documents.filter((d) => d.status !== 'rejected').map((d) => d.type);
  return requiredDocuments(vehicle).filter((type) => !usable.includes(type));
}

export const toOwnPartner = (row: PartnerRow): OwnDeliveryPartner => ({
  id: row.id,
  status: row.status,
  statusReason: row.statusReason,
  vehicle: row.vehicle,
  vehicleNumber: row.vehicleNumber,
  documents: row.documents.map((d) => ({
    id: d.id,
    type: d.type,
    fileName: d.fileName,
    status: d.status,
    note: d.note,
    uploadedAt: d.uploadedAt.toISOString(),
  })),
  missing: missingDocuments(row),
  isOnline: row.isOnline,
});

/** The assignment of the person who has the order, or had it last. */
export const taken = {
  where: {
    status: { in: ['accepted', 'picked_up', 'delivered', 'undelivered'] as DeliveryStatus[] },
  },
  include: { partner: { include: { user: true } } },
} satisfies Prisma.Order$deliveriesArgs;
type Taken = Prisma.DeliveryAssignmentGetPayload<{ include: (typeof taken)['include'] }>;

/** Enough to recognise someone at the door or the counter. */
export const toRider = ({ partner }: Taken): Rider => ({
  name: firstName(partner.user.name),
  vehicle: partner.vehicle,
  vehicleNumber: partner.vehicleNumber,
});

export const firstName = (name: string | null): string | null =>
  name?.trim().split(/\s+/)[0] || null;

import { asOrderNumber, containing, isUuid, matchingPerson } from '../common/search';
import type { Prisma } from '../generated/prisma/client';

/** Orders by number or id, by restaurant, or by customer. */
export function ordersMatching(search: string): Prisma.OrderWhereInput {
  const number = asOrderNumber(search);
  return {
    OR: [
      ...(number ? [{ number }] : []),
      ...(isUuid(search) ? [{ id: search }] : []),
      { restaurantName: containing(search) },
      { customer: matchingPerson(search) },
    ],
  };
}

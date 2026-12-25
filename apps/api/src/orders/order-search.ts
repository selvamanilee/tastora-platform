import { asOrderNumber, containing, isUuid, matchingPerson } from '../common/search';
import type { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';

/** Past this many, naming each customer in the query costs more than it saves. */
const FEW = 500;

/** Orders by number or id, by restaurant, or by customer. */
export async function ordersMatching(
  prisma: PrismaService,
  search: string,
): Promise<Prisma.OrderWhereInput> {
  const number = asOrderNumber(search);
  // Looked up first, because PostgreSQL would otherwise read every order to compare its customer.
  const customers = await prisma.user.findMany({
    where: matchingPerson(search),
    select: { id: true },
    take: FEW + 1,
  });
  return {
    OR: [
      ...(number ? [{ number }] : []),
      ...(isUuid(search) ? [{ id: search }] : []),
      { restaurantName: containing(search) },
      customers.length > FEW
        ? { customer: matchingPerson(search) }
        : { customerId: { in: customers.map(({ id }) => id) } },
    ],
  };
}

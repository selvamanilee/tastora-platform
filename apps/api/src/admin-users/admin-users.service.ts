import { HttpStatus, Injectable } from '@nestjs/common';
import type { UserListQuery } from '@tastora/schemas';
import type { Page, Role, UserSummary } from '@tastora/types';
import { roleNames, type UserWithRoles, withRoles } from '../auth/user-view';
import { ApiException } from '../common/api-exception';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';

/** Any constant works, as long as nothing else uses it. */
const ROLE_CHANGE_LOCK = 7_201;

@Injectable()
export class AdminUsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list({ search, page, pageSize }: UserListQuery): Promise<Page<UserSummary>> {
    const contains = { contains: search, mode: 'insensitive' as const };
    const where: Prisma.UserWhereInput = search
      ? { OR: [{ name: contains }, { email: contains }, { phone: contains }] }
      : {};
    const [users, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        include: withRoles,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items: users.map(toSummary), page, pageSize, total };
  }

  async setRoles(actorId: string, userId: string, roles: Role[]): Promise<UserSummary> {
    if (actorId === userId) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'OWN_ROLES',
        'You can’t change your own roles. Ask another administrator.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      // One role change at a time, and only by someone who is still an administrator. Otherwise
      // two administrators could remove each other and leave the platform with none.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ROLE_CHANGE_LOCK})`;
      const actor = await tx.userRole.count({
        where: { userId: actorId, role: { name: 'admin' } },
      });
      if (actor === 0) {
        throw new ApiException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN',
          'Your account doesn’t have access to this.',
        );
      }

      const user = await tx.user.findUnique({ where: { id: userId }, include: withRoles });
      if (!user) throw new ApiException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'User not found.');

      const before = roleNames(user);
      const after = [...roles].sort();
      if (before.join() === after.join()) return toSummary(user);

      await tx.userRole.deleteMany({ where: { userId, role: { name: { notIn: roles } } } });
      const updated = await tx.user.update({
        where: { id: userId },
        data: {
          roles: {
            create: roles
              .filter((role) => !before.includes(role))
              .map((name) => ({ role: { connect: { name } } })),
          },
        },
        include: withRoles,
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'user.roles_changed',
          entityType: 'user',
          entityId: userId,
          details: { before, after },
        },
      });
      return toSummary(updated);
    });
  }
}

function toSummary(user: UserWithRoles): UserSummary {
  const { id, name, email, phone, status, createdAt } = user;
  const roles = roleNames(user);
  return { id, name, email, phone, status, roles, createdAt: createdAt.toISOString() };
}

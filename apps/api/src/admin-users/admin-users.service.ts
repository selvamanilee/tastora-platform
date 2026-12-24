import { HttpStatus, Injectable } from '@nestjs/common';
import type { UserListQuery } from '@tastora/schemas';
import {
  type AdminUser,
  APP_ROLES,
  type CurrentUser,
  type Page,
  type Role,
  type UserStatus,
  type UserSummary,
} from '@tastora/types';
import { roleNames, type UserWithRoles, withRoles } from '../auth/user-view';
import { ApiException } from '../common/api-exception';
import { recordAudit } from '../common/audit';
import { matchingPerson } from '../common/search';
import { PrismaService } from '../database/prisma.service';
import { AssignmentsService } from '../ordering/assignments.service';
import type { Prisma } from '../generated/prisma/client';
import { summaryParts, toOrderSummary } from '../orders/admin-order-views';
import { notFound } from '../restaurants/restaurant-access.service';

/** Any constant works, as long as nothing else uses it. */
const ROLE_CHANGE_LOCK = 7_201;
const LATEST_ORDERS = 10;

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assignments: AssignmentsService,
  ) {}

  async list(query: UserListQuery): Promise<Page<UserSummary>> {
    const { search, role, status, page, pageSize } = query;
    const where: Prisma.UserWhereInput = {
      status,
      ...(role && { roles: { some: { role: { name: role } } } }),
      ...(search && matchingPerson(search)),
    };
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

  async get(id: string): Promise<AdminUser> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: {
        ...withRoles,
        restaurant: { select: { id: true, name: true, status: true } },
        deliveryPartner: { select: { id: true } },
        orders: { include: summaryParts, orderBy: { createdAt: 'desc' }, take: LATEST_ORDERS },
        _count: { select: { tickets: { where: { status: { not: 'resolved' } } } } },
      },
    });
    if (!user) throw notFound('User');
    const [placed, delivered] = await this.prisma.$transaction([
      this.prisma.order.count({ where: { customerId: id, placedAt: { not: null } } }),
      this.prisma.order.aggregate({
        where: { customerId: id, status: 'delivered' },
        _count: true,
        _sum: { totalPaise: true },
      }),
    ]);
    return {
      ...toSummary(user),
      statusReason: user.statusReason,
      orders: {
        placed,
        delivered: delivered._count,
        spentPaise: delivered._sum.totalPaise ?? 0,
        latest: user.orders.map(toOrderSummary),
      },
      restaurant: user.restaurant,
      deliveryPartnerId: user.deliveryPartner?.id ?? null,
      openTickets: user._count.tickets,
    };
  }

  /** Takes effect at once: every request looks at the status of the account. */
  async setStatus(
    actor: CurrentUser,
    id: string,
    status: UserStatus,
    reason: string | null = null,
  ): Promise<AdminUser> {
    const refuse = (code: string, message: string) =>
      new ApiException(HttpStatus.FORBIDDEN, code, message);
    if (actor.id === id) throw refuse('OWN_ACCOUNT', 'You can’t suspend your own account.');
    await this.prisma.$transaction(async (tx) => {
      // Shared with role changes, so that nobody becomes an administrator meanwhile.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ROLE_CHANGE_LOCK})`;
      const user = await tx.user.findUnique({ where: { id }, include: withRoles });
      if (!user) throw notFound('User');
      if (user.status === status) return;
      const roles = roleNames(user);
      if (roles.includes('admin')) {
        throw refuse(
          'IS_ADMIN',
          'Administrators can’t be suspended. Take away the administrator role first.',
        );
      }
      if (roles.some((role) => APP_ROLES.admin.includes(role)) && !actor.roles.includes('admin')) {
        throw refuse('IS_STAFF', 'Only an administrator can do this to someone who works here.');
      }
      await tx.user.update({ where: { id }, data: { status, statusReason: reason } });
      if (status === 'suspended') {
        const at = new Date();
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: at },
        });
        await tx.deliveryPartner.updateMany({ where: { userId: id }, data: { isOnline: false } });
        // Someone else collects it. What is already on its way still has to arrive.
        await this.assignments.end(
          tx,
          { partner: { userId: id }, status: { in: ['offered', 'accepted'] } },
          'released',
        );
      }
      await recordAudit(tx, {
        actorId: actor.id,
        action: status === 'suspended' ? 'user.suspended' : 'user.reinstated',
        entityType: 'user',
        entityId: id,
        details: reason ? { reason } : {},
      });
    });
    return this.get(id);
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

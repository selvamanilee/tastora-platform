import { Injectable } from '@nestjs/common';
import {
  type RolePermissions,
  STAFF_ROLES,
  type StaffPermission,
  type StaffRole,
} from '@tastora/types';
import { toStaffPermissions } from '../auth/user-view';
import { recordAudit } from '../common/audit';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';

const parts = {
  permissions: true,
  _count: { select: { users: true } },
} satisfies Prisma.RoleInclude;
type Row = Prisma.RoleGetPayload<{ include: typeof parts }>;

/** Which staff role may do what. Every request reads it, so a change applies at once. */
@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<RolePermissions[]> {
    const rows = await this.prisma.role.findMany({
      where: { name: { in: [...STAFF_ROLES] } },
      include: parts,
    });
    return STAFF_ROLES.map((name) => toView(rows.find((row) => row.name === name)!));
  }

  async update(
    actorId: string,
    name: StaffRole,
    permissions: StaffPermission[],
  ): Promise<RolePermissions> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM roles WHERE name = ${name}::role_name FOR UPDATE`;
      const role = await tx.role.findUniqueOrThrow({ where: { name }, include: parts });
      const before = toStaffPermissions(role.permissions);
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      await tx.rolePermission.createMany({
        data: permissions.map((permission) => ({ roleId: role.id, permission })),
      });
      await recordAudit(tx, {
        actorId,
        action: 'role.permissions_changed',
        entityType: 'role',
        entityId: role.id,
        details: {
          role: name,
          added: permissions.filter((permission) => !before.includes(permission)),
          removed: before.filter((permission) => !permissions.includes(permission)),
        },
      });
      return toView(await tx.role.findUniqueOrThrow({ where: { name }, include: parts }));
    });
  }
}

const toView = (row: Row): RolePermissions => ({
  role: row.name as StaffRole,
  permissions: toStaffPermissions(row.permissions),
  people: row._count.users,
});

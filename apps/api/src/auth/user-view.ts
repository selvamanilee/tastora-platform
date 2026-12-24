import {
  APP_ROLES,
  type AppName,
  type CurrentUser,
  FIXED_PERMISSIONS,
  type Permission,
  type Role,
  STAFF_PERMISSIONS,
  STAFF_ROLES,
  type StaffPermission,
  type StaffRole,
} from '@tastora/types';
import type { Prisma, User } from '../generated/prisma/client';

export const withRoles = {
  roles: { include: { role: { include: { permissions: true } } } },
} satisfies Prisma.UserInclude;

export type UserWithRoles = Prisma.UserGetPayload<{ include: typeof withRoles }>;

export const roleNames = (user: UserWithRoles): Role[] =>
  user.roles.map(({ role }) => role.name).sort();

const isStaffRole = (role: Role): role is StaffRole =>
  (STAFF_ROLES as readonly Role[]).includes(role);

/** Leaves out what an older version stored and this one does not know. */
export const toStaffPermissions = (rows: { permission: string }[]): StaffPermission[] =>
  STAFF_PERMISSIONS.filter((known) => rows.some(({ permission }) => permission === known));

/** What someone may do in one app. Staff roles have what an administrator chose for them. */
function permissionsIn(app: AppName, user: UserWithRoles): Permission[] {
  const granted = user.roles.flatMap<Permission>(({ role: { name, permissions } }) => {
    if (!APP_ROLES[app].includes(name)) return [];
    return isStaffRole(name) ? toStaffPermissions(permissions) : FIXED_PERMISSIONS[name];
  });
  return [...new Set(granted)];
}

export function toCurrentUser(user: User & UserWithRoles, app: AppName): CurrentUser {
  const roles = roleNames(user);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    roles,
    permissions: permissionsIn(app, user),
  };
}

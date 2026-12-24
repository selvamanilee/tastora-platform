import { type AppName, type CurrentUser, permissionsFor, type Role } from '@tastora/types';
import type { Prisma, User } from '../generated/prisma/client';

export const withRoles = { roles: { include: { role: true } } } satisfies Prisma.UserInclude;

export type UserWithRoles = Prisma.UserGetPayload<{ include: typeof withRoles }>;

export const roleNames = (user: UserWithRoles): Role[] =>
  user.roles.map(({ role }) => role.name).sort();

export function toCurrentUser(user: User & UserWithRoles, app: AppName): CurrentUser {
  const roles = roleNames(user);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    roles,
    permissions: permissionsFor(roles, app),
  };
}

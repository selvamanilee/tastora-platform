'use client';

import { useAuth } from '@tastora/api-client/react';
import type { Permission } from '@tastora/types';

/** Whether the signed-in person may do something. The API checks it again. */
export function useCan(): (permission: Permission) => boolean {
  const auth = useAuth();
  return (permission) => auth.status === 'signed-in' && auth.user.permissions.includes(permission);
}

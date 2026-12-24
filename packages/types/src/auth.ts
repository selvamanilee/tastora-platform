export const ROLES = [
  'customer',
  'restaurant_owner',
  'restaurant_staff',
  'delivery_partner',
  'support_agent',
  'admin',
] as const;
export type Role = (typeof ROLES)[number];

export const APPS = ['customer', 'partner', 'delivery', 'admin'] as const;
export type AppName = (typeof APPS)[number];

/** Every auth request names its app here. A custom header also forces a CORS preflight, which stops CSRF. */
export const APP_HEADER = 'x-tastora-app';

/**
 * Roles that count in each app's sessions. An administrator signed in to the customer app has only
 * a customer's rights there, so a flaw in one app cannot reach another app's powers.
 */
export const APP_ROLES: Record<AppName, readonly Role[]> = {
  customer: ['customer'],
  partner: ['restaurant_owner', 'restaurant_staff'],
  delivery: ['delivery_partner'],
  admin: ['support_agent', 'admin'],
};

export const PERMISSIONS = [
  'users:read',
  'users:manage-roles',
  /** Always limited to the restaurant the person owns. */
  'restaurant:manage',
  'restaurants:read',
  'restaurants:review',
  'cuisines:manage',
  'coupons:manage',
  'charges:manage',
  'payments:read',
  /** Refunds and reconciliation. */
  'payments:manage',
  /** Always limited to the person's own profile and jobs. */
  'delivery:work',
  'delivery-partners:read',
  'delivery-partners:review',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Each phase adds the permissions its endpoints need. */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  customer: [],
  restaurant_owner: ['restaurant:manage'],
  restaurant_staff: [],
  delivery_partner: ['delivery:work'],
  support_agent: ['users:read', 'restaurants:read', 'payments:read', 'delivery-partners:read'],
  admin: [
    'users:read',
    'users:manage-roles',
    'restaurants:read',
    'restaurants:review',
    'cuisines:manage',
    'coupons:manage',
    'charges:manage',
    'payments:read',
    'payments:manage',
    'delivery-partners:read',
    'delivery-partners:review',
  ],
};

export function permissionsFor(roles: readonly Role[], app: AppName): Permission[] {
  const effective = roles.filter((role) => APP_ROLES[app].includes(role));
  return [...new Set(effective.flatMap((role) => ROLE_PERMISSIONS[role]))];
}

export interface CurrentUser {
  id: string;
  /** Null until a person who signed up by phone gives their name. */
  name: string | null;
  email: string | null;
  /** E.164, and always verified by a one-time code. */
  phone: string | null;
  roles: Role[];
  /** What this session may do, given the app it belongs to. */
  permissions: Permission[];
}

export interface AuthResult {
  accessToken: string;
  user: CurrentUser;
}

export interface OtpSent {
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

export interface SessionInfo {
  id: string;
  app: AppName;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string;
  isCurrent: boolean;
}

export type UserStatus = 'active' | 'suspended';

export interface UserSummary {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  status: UserStatus;
  roles: Role[];
  createdAt: string;
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

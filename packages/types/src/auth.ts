export const ROLES = [
  'customer',
  'restaurant_owner',
  'restaurant_staff',
  'delivery_partner',
  'support_agent',
  'operations_manager',
  'finance_manager',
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
  admin: ['support_agent', 'operations_manager', 'finance_manager', 'admin'],
};

/** What staff can be allowed to do. An administrator chooses it for each role. */
export const STAFF_PERMISSIONS = [
  /** Money and activity across the platform, and downloads. */
  'reports:read',
  'orders:read',
  /** Stop an order, or finish one that got stuck. */
  'orders:manage',
  'users:read',
  'users:suspend',
  'restaurants:read',
  'restaurants:review',
  'cuisines:manage',
  'delivery-partners:read',
  'delivery-partners:review',
  'payments:read',
  /** Refunds and reconciliation. */
  'payments:manage',
  'settlements:read',
  /** Pay restaurants and delivery partners, and correct what they are owed. */
  'settlements:manage',
  'coupons:manage',
  /** Fees, taxes, commission and what delivery partners are paid. */
  'charges:manage',
  'support:work',
  'reviews:moderate',
  /** See what was sent to people, send it again, and change its wording. */
  'messages:manage',
  'audit:read',
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

export const PERMISSIONS = [
  ...STAFF_PERMISSIONS,
  /** Only administrators. Anyone else could use them to give themselves the rest. */
  'users:manage-roles',
  'permissions:manage',
  /** Always limited to the restaurant the person owns. */
  'restaurant:manage',
  /** Always limited to the person's own profile and jobs. */
  'delivery:work',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Changing something needs seeing it first. */
export const PERMISSION_NEEDS: Partial<Record<StaffPermission, StaffPermission>> = {
  'orders:manage': 'orders:read',
  'users:suspend': 'users:read',
  'restaurants:review': 'restaurants:read',
  'delivery-partners:review': 'delivery-partners:read',
  'payments:manage': 'payments:read',
  'settlements:manage': 'settlements:read',
};

/** Staff roles whose permissions an administrator can change. */
export const STAFF_ROLES = ['support_agent', 'operations_manager', 'finance_manager'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** Rights that nobody can change. */
export const FIXED_PERMISSIONS: Record<Exclude<Role, StaffRole>, readonly Permission[]> = {
  customer: [],
  restaurant_owner: ['restaurant:manage'],
  restaurant_staff: [],
  delivery_partner: ['delivery:work'],
  admin: [...STAFF_PERMISSIONS, 'users:manage-roles', 'permissions:manage'],
};

export interface RolePermissions {
  role: StaffRole;
  permissions: StaffPermission[];
  /** How many people have the role. */
  people: number;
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

export const USER_STATUSES = ['active', 'suspended'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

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

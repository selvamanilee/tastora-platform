import type { Role, StaffPermission } from '@tastora/types';

export const ROLE_LABELS: Record<Role, { name: string; description: string }> = {
  customer: { name: 'Customer', description: 'Orders food' },
  restaurant_owner: { name: 'Restaurant owner', description: 'Runs a restaurant and its branches' },
  restaurant_staff: { name: 'Restaurant staff', description: 'Works in a restaurant branch' },
  delivery_partner: { name: 'Delivery partner', description: 'Collects and delivers orders' },
  support_agent: { name: 'Support agent', description: 'Answers questions about orders' },
  operations_manager: {
    name: 'Operations manager',
    description: 'Keeps orders moving, and checks restaurants and delivery partners',
  },
  finance_manager: {
    name: 'Finance manager',
    description: 'Looks after payments, settlements and charges',
  },
  admin: {
    name: 'Administrator',
    description: 'Can do everything, and decides what the other staff may do',
  },
};

export const PERMISSION_GROUPS: {
  title: string;
  permissions: Partial<Record<StaffPermission, string>>;
}[] = [
  {
    title: 'Orders and support',
    permissions: {
      'orders:read': 'See orders',
      'orders:manage': 'Cancel and finish orders',
      'support:work': 'Answer support questions',
      'messages:manage': 'See and word messages to people, and send them again',
    },
  },
  {
    title: 'Restaurants',
    permissions: {
      'restaurants:read': 'See restaurants and branches',
      'restaurants:review': 'Approve and suspend restaurants, pause branches, open documents',
      'cuisines:manage': 'Change cuisines',
      'reviews:moderate': 'Hide reviews',
    },
  },
  {
    title: 'People',
    permissions: {
      'users:read': 'See users',
      'users:suspend': 'Suspend users',
      'delivery-partners:read': 'See delivery partners',
      'delivery-partners:review': 'Approve and suspend delivery partners, open documents',
    },
  },
  {
    title: 'Money',
    permissions: {
      'payments:read': 'See payments and refunds',
      'payments:manage': 'Send refunds, and check payments with Razorpay',
      'settlements:read': 'See settlements, commission and partner balances',
      'settlements:manage': 'Settle with restaurants and delivery partners',
      'coupons:manage': 'Create and switch off coupons',
      'charges:manage': 'Change fees, tax, commission and pay',
    },
  },
  {
    title: 'Reports',
    permissions: {
      'reports:read': 'See and download reports',
      'audit:read': 'See the audit log',
    },
  },
];

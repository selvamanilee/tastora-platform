import type { Role } from '@tastora/types';

export const ROLE_LABELS: Record<Role, { name: string; description: string }> = {
  customer: { name: 'Customer', description: 'Orders food' },
  restaurant_owner: { name: 'Restaurant owner', description: 'Runs a restaurant and its branches' },
  restaurant_staff: { name: 'Restaurant staff', description: 'Works in a restaurant branch' },
  delivery_partner: { name: 'Delivery partner', description: 'Collects and delivers orders' },
  support_agent: {
    name: 'Support agent',
    description: 'Can see users and restaurants, but not change them',
  },
  admin: {
    name: 'Administrator',
    description: 'Approves restaurants, and manages cuisines and roles',
  },
};

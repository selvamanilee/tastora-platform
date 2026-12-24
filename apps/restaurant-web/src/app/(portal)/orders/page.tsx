import type { Metadata } from 'next';
import { KitchenBoard } from '@/components/kitchen-board';

export const metadata: Metadata = { title: 'Orders' };

export default function OrdersPage() {
  return <KitchenBoard />;
}

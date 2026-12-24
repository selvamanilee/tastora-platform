import type { Metadata } from 'next';
import { PastOrders } from '@/components/past-orders';

export const metadata: Metadata = { title: 'Past orders' };

export default function PastOrdersPage() {
  return <PastOrders />;
}

import type { Metadata } from 'next';
import { SettlementView } from '@/components/settlements';

export const metadata: Metadata = { title: 'Settlement' };

export default async function SettlementPage({ params }: PageProps<'/settlements/[id]'>) {
  return <SettlementView id={(await params).id} />;
}

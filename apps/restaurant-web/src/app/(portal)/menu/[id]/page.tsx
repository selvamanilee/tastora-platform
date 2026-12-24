import type { Metadata } from 'next';
import { EditItem } from '@/components/item-editor';

export const metadata: Metadata = { title: 'Food item' };

export default async function ItemPage({ params }: PageProps<'/menu/[id]'>) {
  return <EditItem id={(await params).id} />;
}

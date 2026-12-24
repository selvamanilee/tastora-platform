import type { Metadata } from 'next';
import { NewItem } from '@/components/item-editor';

export const metadata: Metadata = { title: 'Add a food item' };

export default async function NewItemPage({ searchParams }: PageProps<'/menu/new'>) {
  const { category } = await searchParams;
  return <NewItem categoryId={typeof category === 'string' ? category : undefined} />;
}

import type { Metadata } from 'next';
import { BranchEditor } from '@/components/branch-editor';

export const metadata: Metadata = { title: 'Branch' };

export default async function BranchPage({ params }: PageProps<'/branches/[id]'>) {
  return <BranchEditor id={(await params).id} />;
}

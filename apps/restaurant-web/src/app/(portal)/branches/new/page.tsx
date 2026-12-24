import type { Metadata } from 'next';
import { NewBranch } from '@/components/branch-form';

export const metadata: Metadata = { title: 'Add a branch' };

export default function NewBranchPage() {
  return <NewBranch />;
}

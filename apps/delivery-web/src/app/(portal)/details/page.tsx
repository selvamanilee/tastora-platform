import type { Metadata } from 'next';
import { ApplicationPage } from '@/components/application';

export const metadata: Metadata = { title: 'Your details' };

export default function Page() {
  return <ApplicationPage />;
}

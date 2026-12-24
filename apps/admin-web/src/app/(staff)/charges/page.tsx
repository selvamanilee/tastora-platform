import { RequireAuth } from '@tastora/ui';
import type { Metadata } from 'next';
import { ChargesForm } from '@/components/charges-form';

export const metadata: Metadata = { title: 'Charges' };

export default function ChargesPage() {
  return (
    <RequireAuth permission="charges:manage">
      <h1 className="display-type mb-8 text-4xl">Charges</h1>
      <ChargesForm />
    </RequireAuth>
  );
}

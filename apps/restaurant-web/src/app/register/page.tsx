import { AuthPage, RegisterForm } from '@tastora/ui';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Create an account' };

export default function RegisterPage() {
  return (
    <AuthPage tone="leaf" product="Partner" title="Create an account">
      <RegisterForm />
    </AuthPage>
  );
}

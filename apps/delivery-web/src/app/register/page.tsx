import { AuthPage, RegisterForm } from '@tastora/ui';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Create an account' };

export default function RegisterPage() {
  return (
    <AuthPage tone="kokum" product="Delivery" title="Create an account">
      <RegisterForm />
    </AuthPage>
  );
}

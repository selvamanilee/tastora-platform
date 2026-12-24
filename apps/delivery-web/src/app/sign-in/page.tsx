import { AuthPage, SignInForm } from '@tastora/ui';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Sign in' };

export default function SignInPage() {
  return (
    <AuthPage tone="kokum" product="Delivery" title="Sign in">
      <SignInForm />
    </AuthPage>
  );
}

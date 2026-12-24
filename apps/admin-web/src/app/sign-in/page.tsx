import { AuthPage, SignInForm } from '@tastora/ui';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Sign in' };

export default function SignInPage() {
  return (
    <AuthPage tone="steel" product="Admin" title="Sign in">
      <SignInForm firstMethod="email" canRegister={false} />
    </AuthPage>
  );
}

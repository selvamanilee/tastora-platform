import type { ReactNode } from 'react';
import { ButtonLink } from './button';

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
      <h1 className="display-type text-4xl">{children}</h1>
      {action}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <div className="-mt-4 mb-2">
      <ButtonLink variant="link" href={href}>
        {children}
      </ButtonLink>
    </div>
  );
}

export function Section({
  id,
  title,
  hint,
  children,
}: {
  id?: string;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="mt-12 scroll-mt-6 border-t border-border pt-6">
      <h2 className="text-2xl font-bold">{title}</h2>
      {hint && <p className="mt-1 max-w-2xl text-muted-foreground">{hint}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function ActionError({ message }: { message: string | undefined }) {
  return message ? (
    <p role="alert" className="mt-2 font-medium text-destructive">
      {message}
    </p>
  ) : null;
}

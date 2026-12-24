import type { ReactNode } from 'react';

/** Lines the page up with the header. */
export function PageBody({ children }: { children: ReactNode }) {
  return (
    <main className="px-5 py-7 sm:px-10 sm:py-10">
      <div className="mx-auto max-w-6xl">{children}</div>
    </main>
  );
}

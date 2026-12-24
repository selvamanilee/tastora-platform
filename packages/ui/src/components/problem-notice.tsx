import type { ReactNode } from 'react';

export function ProblemNotice({ message, children }: { message: string; children?: ReactNode }) {
  return (
    <div role="alert" className="rounded-md border-2 border-destructive bg-white p-4">
      <p className="font-semibold text-destructive">{message}</p>
      {children && <div className="mt-3">{children}</div>}
    </div>
  );
}

import type { ReactNode } from 'react';

/** A few numbers side by side, each under its name. */
export function Figures({ children }: { children: ReactNode }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-x-8 gap-y-6">
      {children}
    </dl>
  );
}

export function Figure({
  label,
  note,
  children,
}: {
  label: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>
        <span className="display-type block py-1 text-[1.625rem] sm:text-3xl tabular-nums">
          {children}
        </span>
        {note && <span className="text-muted-foreground">{note}</span>}
      </dd>
    </div>
  );
}

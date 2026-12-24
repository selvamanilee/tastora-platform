import Link from 'next/link';

const SECTIONS = [
  ['/payments', 'Payments'],
  ['/payments/refunds', 'Refunds'],
  ['/payments/reconciliation', 'Reconciliation'],
] as const;

/** The heading of each payments page, and the way to the others. */
export function PaymentsNav({ current }: { current: (typeof SECTIONS)[number][0] }) {
  return (
    <nav aria-label="Payments" className="mb-8 flex flex-wrap items-baseline gap-x-8 gap-y-1">
      {SECTIONS.map(([href, label]) =>
        href === current ? (
          <h1 key={href} className="display-type text-4xl">
            {label}
          </h1>
        ) : (
          <Link
            key={href}
            href={href}
            className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
          >
            {label}
          </Link>
        ),
      )}
    </nav>
  );
}

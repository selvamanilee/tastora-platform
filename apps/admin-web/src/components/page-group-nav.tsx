import Link from 'next/link';

/** The heading of each page in a group, and the way to the others. */
export function PageGroupNav<Path extends string>({
  label: groupLabel,
  pages,
  current,
}: {
  label: string;
  pages: readonly (readonly [Path, string])[];
  current: Path;
}) {
  return (
    <nav aria-label={groupLabel} className="mb-8 flex flex-wrap items-baseline gap-x-8 gap-y-1">
      {pages.map(([href, label]) =>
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

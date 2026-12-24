import { Button } from './button';

export function Pager({
  total,
  page,
  pageSize,
  noun,
  plural = `${noun}s`,
  onPage,
}: {
  total: number;
  page: number;
  pageSize: number;
  /** Singular. */
  noun: string;
  /** Needed when it isn’t the noun with an “s”. */
  plural?: string;
  onPage: (page: number) => void;
}) {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="mt-5 flex flex-wrap items-center gap-4">
      <p aria-live="polite">
        {total} {total === 1 ? noun : plural}
        {lastPage > 1 && `, page ${page} of ${lastPage}`}
      </p>
      {lastPage > 1 && (
        <>
          <Button variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            Previous
          </Button>
          <Button variant="outline" disabled={page >= lastPage} onClick={() => onPage(page + 1)}>
            Next
          </Button>
        </>
      )}
    </div>
  );
}

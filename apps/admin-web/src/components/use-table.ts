import { useEffect, useState } from 'react';

const DELAY_MS = 300;
export const PAGE_SIZE = 20;

type Filters = Record<string, string>;
/** Filters without the ones left at “All”. */
type Chosen<F extends Filters> = { [K in keyof F]?: Exclude<F[K], ''> };

/** What a table shows: a search that waits until typing pauses, filters, and a page. */
export function useTable<F extends Filters>(initial: F) {
  const [text, setText] = useState('');
  const [state, setState] = useState({ filters: initial, search: '', page: 1 });

  useEffect(() => {
    const timer = setTimeout(() => {
      const search = text.trim();
      setState((current) =>
        current.search === search ? current : { ...current, search, page: 1 },
      );
    }, DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const { filters, search, page } = state;
  const chosen = Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value !== ''),
  ) as Chosen<F>;
  return {
    text,
    setText,
    filters,
    setFilter: <K extends keyof F>(name: K, value: F[K]) =>
      setState((current) => ({
        ...current,
        filters: { ...current.filters, [name]: value },
        page: 1,
      })),
    setPage: (next: number) => setState((current) => ({ ...current, page: next })),
    /** Ready for the API. */
    query: { ...chosen, search, page, pageSize: PAGE_SIZE },
    page,
    isNarrowed: search !== '' || Object.keys(chosen).length > 0,
  };
}

/** The value from an address such as `?view=late`, when it is one we know. */
export const pick = <T extends string>(known: readonly T[], value: string | null): T | undefined =>
  known.find((option) => option === value);

import { useEffect, useState } from 'react';

const DELAY_MS = 300;

/** Text for a search box, and the search and page to load once typing pauses. */
export function useSearch() {
  const [text, setText] = useState('');
  const [query, setQuery] = useState({ search: '', page: 1 });

  useEffect(() => {
    const timer = setTimeout(() => {
      const search = text.trim();
      setQuery((current) => (current.search === search ? current : { search, page: 1 }));
    }, DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  return { text, setText, ...query, setPage: (page: number) => setQuery({ ...query, page }) };
}

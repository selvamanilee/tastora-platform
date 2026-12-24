import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/** Filters live in the address, so that a reload, Back and a shared link keep them. */
export function useFilters<Name extends string>() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const set = (changes: Partial<Record<Name, string | undefined>>) => {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(changes) as [string, string | undefined][]) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  };

  return {
    get: (name: Name) => params.get(name) ?? undefined,
    isOn: (name: Name) => params.get(name) === 'true',
    /** The value if it is one of the choices, otherwise the first of them. */
    oneOf: <T extends string>(name: Name, choices: readonly T[]): T =>
      choices.find((choice) => choice === params.get(name)) ?? choices[0]!,
    set,
  };
}

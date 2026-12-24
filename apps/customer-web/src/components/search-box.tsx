'use client';

import { useSuggestions } from '@tastora/api-client/react';
import { MIN_SEARCH_LENGTH } from '@tastora/schemas';
import type { SearchSuggestions } from '@tastora/types';
import { cn, FoodMark } from '@tastora/ui';
import { useRouter } from 'next/navigation';
import { type KeyboardEvent, type ReactNode, type SubmitEvent, useId, useState } from 'react';
import { useSettled } from '@/lib/hooks';
import { useChosenLocation } from '@/lib/location';

interface Option {
  key: string;
  label: string;
  /** What kind of result it is. */
  kind: ReactNode;
  href: string;
}

const toOptions = ({ cuisines, restaurants, dishes }: SearchSuggestions): Option[] => [
  ...cuisines.map(({ slug, name }) => ({
    key: `cuisine/${slug}`,
    label: name,
    kind: 'Cuisine',
    href: `/?cuisine=${slug}`,
  })),
  ...restaurants.map(({ slug, name }) => ({
    key: `restaurant/${slug}`,
    label: name,
    kind: 'Restaurant',
    href: `/restaurants/${slug}`,
  })),
  ...dishes.map(({ name, foodType }) => ({
    key: `dish/${foodType}/${name}`,
    label: name,
    kind: <FoodMark type={foodType} />,
    href: `/search?q=${encodeURIComponent(name)}`,
  })),
];

/** Search with suggestions. Follows the ARIA combobox pattern. */
export function SearchBox({ initial = '', className }: { initial?: string; className?: string }) {
  const router = useRouter();
  const listId = useId();
  const { point } = useChosenLocation();
  const [text, setText] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const typed = text.trim();
  const suggestions = useSuggestions(useSettled(open ? typed : ''), point);
  const options =
    open && typed.length >= MIN_SEARCH_LENGTH && suggestions.data
      ? toOptions(suggestions.data)
      : [];
  const current = options[active];

  const go = (href: string) => {
    setOpen(false);
    setActive(-1);
    router.push(href);
  };

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (current) {
      setText(current.label);
      go(current.href);
    } else if (typed.length >= MIN_SEARCH_LENGTH) {
      go(`/search?q=${encodeURIComponent(typed)}`);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false);
      setActive(-1);
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || options.length === 0) return;
    event.preventDefault();
    // One extra stop, -1, stands for the text itself.
    const stops = options.length + 1;
    setActive(((active + 1 + step + stops) % stops) - 1);
  }

  return (
    <form
      role="search"
      onSubmit={submit}
      className={cn('relative', className)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <div className="flex min-h-12 items-center rounded-md border-2 border-leaf-deep bg-white focus-within:outline-2 focus-within:outline-leaf-deep">
        <input
          type="search"
          role="combobox"
          aria-label="Search for a dish or restaurant"
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={current ? `${listId}-${active}` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={60}
          placeholder="Dish or restaurant"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 self-stretch rounded-md bg-transparent px-3.5 outline-none placeholder:text-muted-foreground"
        />
        <button type="submit" className="min-h-11 rounded-sm px-4 font-semibold -outline-offset-3">
          Search
        </button>
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label="Suggestions"
        hidden={options.length === 0}
        className="absolute inset-x-0 top-full z-20 mt-1.5 rounded-md border-2 border-leaf-deep bg-white py-1"
      >
        {options.map((option, index) => (
          <li
            key={option.key}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            // Keeps the focus in the box, so that it does not close before the click.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => {
              setText(option.label);
              go(option.href);
            }}
            className={cn(
              'flex min-h-11 cursor-pointer items-center justify-between gap-4 px-3.5 hover:bg-muted',
              index === active && 'bg-muted',
            )}
          >
            <span>{option.label}</span>
            <span className="text-muted-foreground">{option.kind}</span>
          </li>
        ))}
      </ul>
    </form>
  );
}

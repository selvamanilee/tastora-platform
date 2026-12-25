'use client';

import type { Page } from '@tastora/types';
import { Pager, QueryView, ScrollTable, SelectField, TextField } from '@tastora/ui';
import type { ComponentProps, ReactNode } from 'react';
import { PAGE_SIZE } from './use-table';

export interface Column<T> {
  heading: string;
  cell: (item: T) => ReactNode;
  /** Numbers line up on the right. */
  isNumber?: boolean;
  /** For a column of buttons, which needs no visible heading. */
  hideHeading?: boolean;
}

/** One page of a list from the API, while it loads, when it fails and when it is empty. */
export function DataTable<T>({
  query,
  getKey,
  columns,
  noun,
  plural = `${noun}s`,
  empty,
  page,
  onPage,
  className = 'min-w-[48rem]',
}: {
  query: ComponentProps<typeof QueryView<Page<T>>>['query'];
  getKey: (item: T) => string;
  columns: Column<T>[];
  noun: string;
  plural?: string;
  empty: string;
  page: number;
  onPage: (page: number) => void;
  /** Its smallest width. A phone scrolls it sideways. */
  className?: string;
}) {
  return (
    <div className="mt-8">
      <QueryView query={query} loadingLabel={`Loading ${plural}`}>
        {({ items, total }) =>
          items.length === 0 ? (
            <p>{empty}</p>
          ) : (
            <>
              <ScrollTable label={plural} aria-busy={query.isFetching}>
                <table className={`w-full border-collapse text-left ${className}`}>
                  <thead>
                    <tr className="border-b-2 border-foreground">
                      {columns.map(({ heading, isNumber, hideHeading }) => (
                        <th
                          key={heading}
                          className={`py-2 pr-6 last:pr-0 ${isNumber ? 'text-right' : ''}`}
                        >
                          {hideHeading ? <span className="sr-only">{heading}</span> : heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={getKey(item)} className="border-b border-border align-top">
                        {columns.map(({ heading, cell, isNumber }) => (
                          <td
                            key={heading}
                            className={`py-3 pr-6 last:pr-0 ${isNumber ? 'text-right tabular-nums' : ''}`}
                          >
                            {cell(item)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
              <Pager
                total={total}
                page={page}
                pageSize={PAGE_SIZE}
                noun={noun}
                plural={plural}
                onPage={onPage}
              />
            </>
          )
        }
      </QueryView>
    </div>
  );
}

/** The second line of a cell. */
export const Detail = ({ children }: { children: ReactNode }) => (
  <span className="block text-muted-foreground">{children}</span>
);

export const Filters = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-start gap-x-4 gap-y-4 sm:gap-x-6">{children}</div>
);

export function FilterSelect<V extends string>({
  label,
  options,
  value,
  onChange,
  all = 'All',
}: {
  label: string;
  options: Partial<Record<V, string>>;
  value: V | '';
  onChange: (value: V | '') => void;
  /** What no choice is called. */
  all?: string;
}) {
  return (
    <SelectField
      label={label}
      className="w-[calc(50%-0.5rem)] min-w-36 sm:w-48"
      value={value}
      onChange={(event) => onChange(event.target.value as V | '')}
    >
      <option value="">{all}</option>
      {Object.entries<string | undefined>(options).map(([key, name]) => (
        <option key={key} value={key}>
          {name}
        </option>
      ))}
    </SelectField>
  );
}

export function FilterDay({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <TextField
      label={label}
      type="date"
      className="w-[calc(50%-0.5rem)] min-w-36 sm:w-44"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function SearchField({
  hint,
  text,
  setText,
}: {
  hint: string;
  text: string;
  setText: (text: string) => void;
}) {
  return (
    <TextField
      label="Search"
      hint={hint}
      type="search"
      maxLength={100}
      className="w-full max-w-sm"
      value={text}
      onChange={(event) => setText(event.target.value)}
    />
  );
}

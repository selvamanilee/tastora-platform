'use client';

import { Button, TextField } from '@tastora/ui';

export interface OptionRow {
  key: number;
  /** Missing until it has been saved. */
  id?: string;
  name: string;
  /** In rupees, as typed. */
  price: string;
  isAvailable?: boolean;
}

/** An editable list of variants or add-ons. */
export function OptionRows({
  title,
  singular,
  hint,
  priceLabel,
  name,
  priceField,
  hasAvailability = false,
  rows,
  errorFor,
  onChange,
}: {
  title: string;
  singular: string;
  hint: string;
  priceLabel: string;
  /** Where the schema reports problems: `name.0.name` and `name.0.priceField`. */
  name: string;
  priceField: string;
  hasAvailability?: boolean;
  rows: OptionRow[];
  errorFor: (path: string) => string | undefined;
  onChange: (rows: OptionRow[]) => void;
}) {
  const edit = (key: number, part: Partial<OptionRow>) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...part } : row)));

  return (
    <fieldset className="border-t border-border pt-5">
      <legend className="sr-only">{title}</legend>
      <p aria-hidden className="font-semibold">
        {title}
      </p>
      <p className="text-muted-foreground">{hint}</p>
      <ul className="mt-3 space-y-4">
        {rows.map((row, index) => {
          const which = `${singular} ${index + 1}`;
          const label = row.name || which;
          return (
            <li key={row.key} className="flex flex-wrap items-start gap-x-4 gap-y-2">
              <TextField
                label="Name"
                aria-label={`Name of ${which}`}
                className="min-w-40 flex-1"
                name={`${name}.${index}.name`}
                value={row.name}
                error={errorFor(`${name}.${index}.name`)}
                onChange={(event) => edit(row.key, { name: event.target.value })}
              />
              <TextField
                label={priceLabel}
                aria-label={`${priceLabel}, ${which}`}
                prefix="₹"
                inputMode="decimal"
                className="w-32"
                name={`${name}.${index}.${priceField}`}
                value={row.price}
                error={errorFor(`${name}.${index}.${priceField}`)}
                onChange={(event) => edit(row.key, { price: event.target.value })}
              />
              <div className="flex items-center gap-x-5 sm:mt-7.5 sm:min-h-12">
                {hasAvailability && (
                  <label className="flex min-h-11 cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      className="size-5 accent-leaf"
                      checked={row.isAvailable ?? true}
                      onChange={(event) => edit(row.key, { isAvailable: event.target.checked })}
                    />
                    Available
                  </label>
                )}
                <Button
                  variant="link"
                  aria-label={`Remove ${label}`}
                  onClick={() => onChange(rows.filter((r) => r.key !== row.key))}
                >
                  Remove
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <Button
        variant="outline"
        className="mt-4"
        onClick={() =>
          onChange([
            ...rows,
            { key: Math.max(-1, ...rows.map((r) => r.key)) + 1, name: '', price: '' },
          ])
        }
      >
        Add {singular === 'add-on' ? 'an add-on' : 'a variant'}
      </Button>
    </fieldset>
  );
}

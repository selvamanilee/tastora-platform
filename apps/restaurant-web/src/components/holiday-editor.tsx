'use client';

import { useAction, useApi, useInvalidate } from '@tastora/api-client/react';
import type { Branch } from '@tastora/types';
import { Button, TextField } from '@tastora/ui';
import { type SubmitEvent, useState } from 'react';
import { ActionError } from './parts';

const dateFormat = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'UTC' });

/** Each change is saved at once. */
export function HolidayEditor({ branch }: { branch: Branch }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const [date, setDate] = useState('');

  const save = (holidays: string[]) =>
    run(async () => {
      await client.setHolidays(branch.id, { holidays });
      await invalidate('branches');
    });

  const add = async (event: SubmitEvent) => {
    event.preventDefault();
    if (date && (await save([...branch.holidays, date]))) setDate('');
  };

  return (
    <div className="max-w-2xl">
      {branch.holidays.length > 0 && (
        <ul className="mb-5 divide-y divide-border border-y border-border">
          {branch.holidays.map((holiday) => {
            const name = dateFormat.format(new Date(holiday));
            return (
              <li key={holiday} className="flex items-center justify-between gap-4">
                {name}
                <Button
                  variant="link"
                  aria-label={`Remove ${name}`}
                  disabled={pending}
                  onClick={() => save(branch.holidays.filter((h) => h !== holiday))}
                >
                  Remove
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-wrap items-end gap-4">
        <TextField
          label="Date"
          type="date"
          required
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
        <Button type="submit" variant="outline" className="min-h-12" disabled={pending}>
          {pending ? 'Saving' : 'Add date'}
        </Button>
      </form>
      <ActionError message={error} />
    </div>
  );
}

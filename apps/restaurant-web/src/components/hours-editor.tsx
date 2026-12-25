'use client';

import { useAction, useApi, useInvalidate } from '@tastora/api-client/react';
import { setHoursSchema } from '@tastora/schemas';
import type { Branch } from '@tastora/types';
import { ActionError, Button, TextField } from '@tastora/ui';
import { useState } from 'react';

/** Monday first, as weeks are written in India. */
const DAYS = [
  { day: 1, name: 'Monday' },
  { day: 2, name: 'Tuesday' },
  { day: 3, name: 'Wednesday' },
  { day: 4, name: 'Thursday' },
  { day: 5, name: 'Friday' },
  { day: 6, name: 'Saturday' },
  { day: 0, name: 'Sunday' },
];
const MIDNIGHT = 24 * 60;

interface Row {
  key: number;
  day: number;
  opens: string;
  closes: string;
}

const toText = (minutes: number) =>
  [Math.floor(minutes / 60) % 24, minutes % 60].map((n) => String(n).padStart(2, '0')).join(':');

const toMinutes = (text: string) => {
  const match = /^(\d{2}):(\d{2})/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : undefined;
};

export function HoursEditor({ branch }: { branch: Branch }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const [rows, setRows] = useState<Row[]>(() =>
    branch.hours.map((h, key) => ({
      key,
      day: h.day,
      opens: toText(h.opensAt),
      closes: toText(h.closesAt),
    })),
  );
  const [problem, setProblem] = useState<string>();
  const [saved, setSaved] = useState(false);

  const change = (next: Row[]) => {
    setRows(next);
    setProblem(undefined);
    setSaved(false);
  };
  const nextKey = Math.max(-1, ...rows.map((r) => r.key)) + 1;
  const monday = rows.filter((row) => row.day === 1);

  const save = () => {
    const hours = rows.map((row) => ({
      day: row.day,
      opensAt: toMinutes(row.opens),
      // As a closing time, midnight is the end of the day.
      closesAt: toMinutes(row.closes) || (row.closes ? MIDNIGHT : undefined),
    }));
    const checked = setHoursSchema.safeParse({ hours });
    if (!checked.success) {
      setProblem(checked.error.issues[0]?.message);
      return;
    }
    void run(async () => {
      await client.setHours(branch.id, checked.data);
      await invalidate('branches', 'restaurant');
      setSaved(true);
    });
  };

  return (
    <div className="max-w-2xl">
      <ul className="divide-y divide-border border-y border-border">
        {DAYS.map(({ day, name }) => {
          const today = rows.filter((row) => row.day === day);
          return (
            <li key={day} className="grid items-start gap-x-6 py-2 sm:grid-cols-[8rem_1fr]">
              <p className="flex min-h-11 items-center font-semibold">{name}</p>
              <div>
                {today.map((row, index) => {
                  const label = today.length > 1 ? `${name}, period ${index + 1}` : name;
                  const edit = (part: Partial<Row>) =>
                    change(rows.map((r) => (r.key === row.key ? { ...r, ...part } : r)));
                  return (
                    <div key={row.key} className="flex flex-wrap items-center gap-x-2.5 pb-2">
                      <TextField
                        type="time"
                        hideLabel
                        label={`${label}: opens`}
                        className="w-34"
                        value={row.opens}
                        onChange={(event) => edit({ opens: event.target.value })}
                      />
                      to
                      <TextField
                        type="time"
                        hideLabel
                        label={`${label}: closes`}
                        className="w-34"
                        value={row.closes}
                        onChange={(event) => edit({ closes: event.target.value })}
                      />
                      <Button
                        variant="link"
                        aria-label={`Remove ${label}`}
                        onClick={() => change(rows.filter((r) => r.key !== row.key))}
                      >
                        Remove
                      </Button>
                    </div>
                  );
                })}
                <div className="flex flex-wrap items-center gap-x-5">
                  {today.length === 0 && <span className="text-muted-foreground">Closed</span>}
                  <Button
                    variant="link"
                    aria-label={`${today.length ? 'Add another period' : 'Add hours'} on ${name}`}
                    onClick={() =>
                      change([
                        ...rows,
                        today.length
                          ? { key: nextKey, day, opens: '', closes: '' }
                          : { key: nextKey, day, opens: '11:00', closes: '23:00' },
                      ])
                    }
                  >
                    {today.length ? 'Add another period' : 'Add hours'}
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {monday.length > 0 && (
        <Button
          variant="link"
          onClick={() =>
            change(
              DAYS.flatMap(({ day }) => monday.map((row) => ({ ...row, day }))).map((row, key) => ({
                ...row,
                key,
              })),
            )
          }
        >
          Use Monday’s hours every day
        </Button>
      )}
      <ActionError message={problem ?? error} />
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <Button onClick={save} disabled={pending}>
          {pending ? 'Saving' : 'Save hours'}
        </Button>
        <span role="status">{saved && 'Hours saved'}</span>
      </div>
    </div>
  );
}

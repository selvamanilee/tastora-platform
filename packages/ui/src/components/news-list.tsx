'use client';

import { useAction, useNotifications, useReadNotifications } from '@tastora/api-client/react';
import Link from 'next/link';
import { Button } from './button';
import { ProblemNotice } from './problem-notice';

/** News nobody has read yet. Takes no space when there is none. */
export function NewsList({
  hrefFor,
  except = [],
}: {
  hrefFor?: (orderId: string) => string;
  /** Orders whose news the page already shows in another way. */
  except?: string[];
}) {
  const { data } = useNotifications();
  const markRead = useReadNotifications();
  const { run, pending, error } = useAction();
  const unread =
    data?.items.filter(({ isRead, orderId }) => !isRead && !except.includes(orderId)) ?? [];
  if (!data || unread.length === 0) return null;
  return (
    <section aria-labelledby="news" className="mb-9 rounded-md bg-muted p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6">
        <h2 id="news" className="text-xl font-bold">
          News
        </h2>
        <Button variant="link" disabled={pending} onClick={() => run(() => markRead(data))}>
          Mark as read
        </Button>
      </div>
      {error && <ProblemNotice message={error} />}
      <ul className="mt-1 space-y-1">
        {unread.map(({ id, orderId, message }) => (
          <li key={id}>
            {hrefFor ? (
              <Link
                href={hrefFor(orderId)}
                className="inline-block py-1 underline underline-offset-4 hover:no-underline"
              >
                {message}
              </Link>
            ) : (
              message
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

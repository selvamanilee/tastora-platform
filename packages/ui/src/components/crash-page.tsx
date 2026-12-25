'use client';

import { useEffect } from 'react';
import { reportPageError } from '../errors';
import { Button } from './button';
import { ProblemNotice } from './problem-notice';

/** What each app's `error.tsx` shows when a page breaks while it is drawn. */
export function CrashPage({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => reportPageError(error), [error]);
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <ProblemNotice message="This page stopped working. What you saved before is safe.">
        <Button onClick={reset}>Open it again</Button>
      </ProblemNotice>
    </main>
  );
}

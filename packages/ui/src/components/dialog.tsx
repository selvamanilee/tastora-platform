'use client';

import { type ReactNode, useEffect, useId, useState } from 'react';

/** Open for as long as it is rendered. `children` gets a function that closes it. */
export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  const titleId = useId();

  // The native dialog traps focus, closes on Escape and returns focus to the button.
  useEffect(() => dialog?.showModal(), [dialog]);

  return (
    <dialog
      ref={setDialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-md bg-white p-6 text-foreground backdrop:bg-leaf-deep/60 sm:p-8"
    >
      <h2 id={titleId} className="text-2xl font-bold">
        {title}
      </h2>
      {children(() => dialog?.close())}
    </dialog>
  );
}

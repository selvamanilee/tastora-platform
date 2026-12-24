'use client';

import { UPLOAD_RULES, type UploadKind } from '@tastora/types';
import { Button } from '@tastora/ui';
import { type ComponentProps, useRef } from 'react';

/** A button that asks for one file and hands it over. */
export function FileButton({
  kind,
  label,
  onFile,
  ...button
}: {
  kind: UploadKind;
  /** Names the file input for screen readers. */
  label: string;
  onFile: (file: File) => void;
} & Omit<ComponentProps<typeof Button>, 'onClick'>) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        aria-label={label}
        accept={UPLOAD_RULES[kind].contentTypes.join(',')}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Lets the same file be chosen again after a failure.
          event.target.value = '';
          if (file) onFile(file);
        }}
      />
      <Button {...button} onClick={() => input.current?.click()} />
    </>
  );
}

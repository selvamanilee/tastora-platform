'use client';

import { type ComponentProps, useState } from 'react';
import { TextField } from '../components/text-field';

export function PasswordField(props: ComponentProps<typeof TextField>) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      {...props}
      type={visible ? 'text' : 'password'}
      autoCapitalize="none"
      spellCheck={false}
      action={
        <button
          type="button"
          aria-pressed={visible}
          aria-label="Show password"
          onClick={() => setVisible(!visible)}
          className="min-h-11 rounded-md px-3.5 font-semibold underline underline-offset-4"
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      }
    />
  );
}

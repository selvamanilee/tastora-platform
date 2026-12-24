import { type ComponentProps, type ReactNode, useId } from 'react';
import { cn } from '../lib';

interface TextFieldProps extends ComponentProps<'input'> {
  label: string;
  hint?: string;
  error?: string;
  /** Shown inside the box, before the text. */
  prefix?: string;
  /** A control at the end of the box, such as “Show”. */
  action?: ReactNode;
}

export function TextField({
  label,
  hint,
  error,
  prefix,
  action,
  className,
  ...input
}: TextFieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;

  return (
    <div className={className}>
      <label htmlFor={id} className="block font-semibold">
        {label}
      </label>
      <div
        className={cn(
          'mt-1.5 flex min-h-12 items-center rounded-md border-2 border-muted-foreground bg-white focus-within:border-ring focus-within:outline-2 focus-within:outline-ring',
          error && 'border-destructive',
        )}
      >
        {prefix && <span className="pl-3.5 text-muted-foreground">{prefix}</span>}
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? noteId : undefined}
          className="min-w-0 flex-1 self-stretch rounded-md bg-transparent px-3.5 outline-none"
          {...input}
        />
        {action}
      </div>
      {note && (
        <p
          id={noteId}
          className={cn('mt-1.5', error ? 'font-medium text-destructive' : 'text-muted-foreground')}
        >
          {note}
        </p>
      )}
    </div>
  );
}

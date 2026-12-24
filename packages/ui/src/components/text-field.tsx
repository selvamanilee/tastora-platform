import { type ComponentProps, type ReactNode, useId } from 'react';
import { cn } from '../lib';

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  /** Hides the label from view where the layout already says it, such as a column heading. */
  hideLabel?: boolean;
  className?: string;
}

interface ControlProps {
  id: string;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
}

/** The label, box and note shared by every kind of field. */
function Field({
  label,
  hint,
  error,
  hideLabel,
  className,
  children,
}: FieldProps & { children: (control: ControlProps) => ReactNode }) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;

  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'block font-semibold'}>
        {label}
      </label>
      <div
        className={cn(
          'flex min-h-12 items-center rounded-md border-2 border-muted-foreground bg-white focus-within:border-ring focus-within:outline-2 focus-within:outline-ring',
          !hideLabel && 'mt-1.5',
          error && 'border-destructive',
        )}
      >
        {children({
          id,
          'aria-invalid': error ? true : undefined,
          'aria-describedby': note ? noteId : undefined,
        })}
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

const CONTROL =
  'min-w-0 flex-1 self-stretch rounded-md bg-transparent px-3.5 outline-none [&[type=time]]:px-2.5 [&::-webkit-calendar-picker-indicator]:ml-1';

interface TextFieldProps extends Omit<ComponentProps<'input'>, 'prefix'>, FieldProps {
  /** Shown inside the box, before the text. */
  prefix?: string;
  /** A control or unit at the end of the box, such as “Show”. */
  action?: ReactNode;
}

export function TextField({
  label,
  hint,
  error,
  hideLabel,
  className,
  prefix,
  action,
  ...input
}: TextFieldProps) {
  return (
    <Field {...{ label, hint, error, hideLabel, className }}>
      {(control) => (
        <>
          {prefix && <span className="pl-3.5 text-muted-foreground">{prefix}</span>}
          <input {...control} className={CONTROL} {...input} />
          {action}
        </>
      )}
    </Field>
  );
}

export function TextArea({
  label,
  hint,
  error,
  hideLabel,
  className,
  ...textarea
}: ComponentProps<'textarea'> & FieldProps) {
  return (
    <Field {...{ label, hint, error, hideLabel, className }}>
      {(control) => (
        <textarea {...control} rows={3} className={cn(CONTROL, 'py-2.5')} {...textarea} />
      )}
    </Field>
  );
}

export function SelectField({
  label,
  hint,
  error,
  hideLabel,
  className,
  children,
  ...select
}: ComponentProps<'select'> & FieldProps) {
  return (
    <Field {...{ label, hint, error, hideLabel, className }}>
      {(control) => (
        <select {...control} className={cn(CONTROL, 'mr-2')} {...select}>
          {children}
        </select>
      )}
    </Field>
  );
}

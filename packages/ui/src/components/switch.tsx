import { cn } from '../lib';

/** An on/off setting that applies at once. `text` says which state it is in. */
export function Switch({
  checked,
  label,
  text,
  disabled,
  onChange,
}: {
  checked: boolean;
  /** What is being switched, for screen readers. */
  label: string;
  text: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="inline-flex min-h-11 shrink-0 items-center gap-2.5 rounded-sm disabled:opacity-60"
    >
      <span
        aria-hidden
        className={cn(
          'flex h-6 w-11 items-center rounded-full p-0.5 transition-colors motion-reduce:transition-none',
          checked ? 'bg-leaf' : 'bg-muted-foreground',
        )}
      >
        <span
          className={cn(
            'size-5 rounded-full bg-white transition-transform motion-reduce:transition-none',
            checked && 'translate-x-5',
          )}
        />
      </span>
      <span aria-hidden>{text}</span>
    </button>
  );
}

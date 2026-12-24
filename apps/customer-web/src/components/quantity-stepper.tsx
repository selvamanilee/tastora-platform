import { MAX_LINE_QUANTITY } from '@tastora/schemas';

/** From 1 up to the most of one dish the API accepts. */
export function QuantityStepper({
  name,
  quantity,
  disabled,
  onChange,
}: {
  /** What is being counted, for screen readers. */
  name: string;
  quantity: number;
  disabled?: boolean;
  onChange: (quantity: number) => void;
}) {
  const button =
    'size-11 rounded-sm text-2xl leading-none font-semibold -outline-offset-3 hover:bg-leaf/10 disabled:opacity-35';
  return (
    <div
      role="group"
      aria-label={`Quantity: ${name}`}
      className="inline-flex items-center rounded-md border-2 border-leaf text-leaf"
    >
      <button
        type="button"
        aria-label={`One less: ${name}`}
        disabled={disabled || quantity <= 1}
        onClick={() => onChange(quantity - 1)}
        className={button}
      >
        −
      </button>
      <span aria-live="polite" className="min-w-7 text-center font-bold tabular-nums">
        {quantity}
      </span>
      <button
        type="button"
        aria-label={`One more: ${name}`}
        disabled={disabled || quantity >= MAX_LINE_QUANTITY}
        onClick={() => onChange(quantity + 1)}
        className={button}
      >
        +
      </button>
    </div>
  );
}

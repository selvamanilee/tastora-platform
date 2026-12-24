/** The name set in type, with a thali standing in for the "o". */
export function Wordmark({ product }: { product?: string }) {
  return (
    <span className="inline-flex items-baseline gap-2 text-2xl">
      <span className="display-type">
        <span className="sr-only">Tastora</span>
        <span aria-hidden className="inline-flex items-baseline">
          Tast
          <svg viewBox="0 0 20 20" className="mx-[0.03em] size-[0.56em]">
            <circle cx="10" cy="10" r="8.2" fill="none" stroke="currentColor" strokeWidth="3.6" />
            <circle cx="10" cy="10" r="2.6" fill="currentColor" />
          </svg>
          ra
        </span>
      </span>
      {product && <span className="font-medium">{product}</span>}
    </span>
  );
}

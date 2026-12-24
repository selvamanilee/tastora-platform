import { formatPaise } from '@tastora/schemas';
import type { AttemptStatus, PaymentAttempt, RefundStatus } from '@tastora/types';
import { formatDateTime } from '@/lib/format';

const ATTEMPT: Record<AttemptStatus, string> = {
  created: 'Not finished',
  failed: 'Didn’t go through',
  authorized: 'Being confirmed',
  released: 'Not completed. Your bank returns the money',
  captured: 'Paid',
};
const REFUND: Record<RefundStatus, string> = {
  pending: 'on its way',
  processing: 'on its way',
  // Staff see it and send it again.
  failed: 'delayed. We’re looking into it',
  processed: 'sent. Banks can take 5 to 7 working days to show it',
};
const METHOD: Record<string, string> = {
  upi: 'UPI',
  card: 'Card',
  netbanking: 'Net banking',
  wallet: 'Wallet',
};

export function PaymentHistory({ attempts }: { attempts: PaymentAttempt[] }) {
  if (attempts.length === 0) return null;
  return (
    <section aria-labelledby="payments">
      <h2 id="payments" className="text-2xl font-bold">
        Online payments
      </h2>
      <ul className="mt-3 divide-y divide-border border-y border-border">
        {attempts.map((attempt) => (
          <li key={attempt.id} className="py-3">
            <p className="flex items-baseline justify-between gap-4 font-semibold">
              {ATTEMPT[attempt.status]}
              <span className="tabular-nums">{formatPaise(attempt.amountPaise)}</span>
            </p>
            <p className="text-muted-foreground">
              {attempt.method && `${METHOD[attempt.method] ?? 'Online'}, `}
              {formatDateTime(attempt.startedAt)}
            </p>
            <p className="break-all text-muted-foreground">Reference {attempt.reference}</p>
            {attempt.refunds.map((refund) => (
              <p key={refund.id} className="mt-2">
                Refund of {formatPaise(refund.amountPaise)} {REFUND[refund.status]}.
              </p>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

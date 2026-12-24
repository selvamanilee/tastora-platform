/** What can still be refunded. Refunds that failed gave their share back. */
export const refundable = (attempt: {
  status: string;
  amountPaise: number;
  refunds: { status: string; amountPaise: number }[];
}): number =>
  attempt.status === 'captured'
    ? attempt.refunds
        .filter(({ status }) => status !== 'failed')
        .reduce((left, refund) => left - refund.amountPaise, attempt.amountPaise)
    : 0;

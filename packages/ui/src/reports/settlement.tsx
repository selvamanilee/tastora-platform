import { ScrollTable } from '../components/scroll-table';
import { formatOrderNumber, formatPaise } from '@tastora/schemas';
import type { Settlement, SettlementStatus } from '@tastora/types';
import { Section } from '../components/page-parts';
import { StatusTag, type StatusTone } from '../components/status-tag';
import { formatDateTime } from '../dates';

const STATUS: Record<SettlementStatus, [StatusTone, string]> = {
  pending: ['waiting', 'To be paid'],
  paid: ['good', 'Paid'],
  cancelled: ['neutral', 'Cancelled'],
};
export function SettlementTag({ status }: { status: SettlementStatus }) {
  const [tone, label] = STATUS[status];
  return <StatusTag tone={tone}>{label}</StatusTag>;
}

/** Every order and correction in a settlement. Together they make its amount. */
export function SettlementContents({ settlement }: { settlement: Settlement }) {
  const { orders, adjustments, amountPaise } = settlement;
  return (
    <>
      {orders.length > 0 && (
        <Section title="Orders">
          <ScrollTable label="Orders">
            <table className="w-full min-w-[44rem] border-collapse text-left">
              <thead>
                <tr className="border-b-2 border-foreground">
                  <th className="py-2 pr-6">Order</th>
                  <th className="py-2 pr-6">Delivered</th>
                  <th className="py-2 pr-6 text-right">Food</th>
                  <th className="py-2 pr-6 text-right">Packaging</th>
                  <th className="py-2 pr-6 text-right">Commission</th>
                  <th className="py-2 text-right">Earned</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.number} className="border-b border-border tabular-nums">
                    <td className="py-3 pr-6 font-semibold">{formatOrderNumber(order.number)}</td>
                    <td className="py-3 pr-6">{formatDateTime(order.completedAt)}</td>
                    <td className="py-3 pr-6 text-right">{formatPaise(order.foodPaise)}</td>
                    <td className="py-3 pr-6 text-right">{formatPaise(order.packagingFeePaise)}</td>
                    <td className="py-3 pr-6 text-right">{formatPaise(-order.commissionPaise)}</td>
                    <td className="py-3 text-right">{formatPaise(order.amountPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </Section>
      )}
      {adjustments.length > 0 && (
        <Section title="Adjustments">
          <ul className="max-w-3xl divide-y divide-border border-y border-border">
            {adjustments.map((item) => (
              <li key={item.id} className="flex justify-between gap-6 py-3">
                <span className="min-w-0 break-words">
                  {item.note}
                  <span className="block text-muted-foreground">
                    {formatDateTime(item.createdAt)}
                  </span>
                </span>
                <span className="tabular-nums">{formatPaise(item.amountPaise)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {orders.length + adjustments.length > 0 && (
        <p className="mt-6 text-xl font-bold">Together {formatPaise(amountPaise)}</p>
      )}
    </>
  );
}

import { PageGroupNav } from './page-group-nav';

const PAGES = [
  ['/payments', 'Payments'],
  ['/payments/refunds', 'Refunds'],
  ['/payments/reconciliation', 'Reconciliation'],
] as const;

export const PaymentsNav = ({ current }: { current: (typeof PAGES)[number][0] }) => (
  <PageGroupNav label="Payments" pages={PAGES} current={current} />
);

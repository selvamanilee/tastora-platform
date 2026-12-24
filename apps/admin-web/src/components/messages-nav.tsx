import { PageGroupNav } from './page-group-nav';

const PAGES = [
  ['/messages', 'Messages'],
  ['/messages/wording', 'Wording'],
] as const;

export const MessagesNav = ({ current }: { current: (typeof PAGES)[number][0] }) => (
  <PageGroupNav label="Messages" pages={PAGES} current={current} />
);

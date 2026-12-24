import { ORDER_ACTORS, ORDER_STATUSES } from '@tastora/types';
import { canMove, isStopped } from './order-moves';

/** The whole rule, written out apart from the code so that neither changes unnoticed. */
const ALLOWED = [
  'awaiting_payment placed customer',
  'awaiting_payment placed system',
  'awaiting_payment payment_failed system',
  'awaiting_payment cancelled customer',
  'placed accepted restaurant',
  'placed rejected restaurant',
  'placed rejected system',
  'placed cancelled customer',
  'accepted preparing restaurant',
  'accepted cancelled customer',
  'accepted cancelled restaurant',
  'preparing ready restaurant',
  'preparing cancelled restaurant',
  'ready picked_up rider',
  'ready cancelled restaurant',
  'picked_up delivered rider',
  'picked_up undelivered rider',
];

describe('canMove', () => {
  it('allows these moves and no others', () => {
    const allowed = ORDER_STATUSES.flatMap((from) =>
      ORDER_STATUSES.flatMap((to) =>
        ORDER_ACTORS.filter((actor) => canMove(from, to, actor)).map((actor) =>
          [from, to, actor].join(' '),
        ),
      ),
    );
    expect(allowed.sort()).toEqual([...ALLOWED].sort());
  });

  it('never leaves a status that is stopped', () => {
    for (const from of ORDER_STATUSES.filter(isStopped)) {
      for (const to of ORDER_STATUSES) {
        for (const actor of ORDER_ACTORS) expect(canMove(from, to, actor)).toBe(false);
      }
    }
  });
});

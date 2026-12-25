import { execFileSync } from 'node:child_process';
import { deliveryTools } from './delivery-support';
import { CHARGES, orderingTools } from './ordering-support';
import { startApp, type TestApp } from './support';

/**
 * What PostgreSQL itself refuses, whatever the code above it does wrong. So these write to the
 * database directly, past every check of the API.
 */
let t: TestApp;
const tools = orderingTools(() => t);
const { collected } = deliveryTools(() => t, tools);

beforeAll(async () => {
  t = await startApp();
});
beforeEach(async () => {
  await t.reset();
  await t.prisma.place.deleteMany();
  await t.prisma.chargeSettings.update({ where: { id: 1 }, data: CHARGES });
});
afterAll(() => t.close());

const run = (sql: string, ...values: unknown[]) => t.prisma.$executeRawUnsafe(sql, ...values);

it('has the tables that schema.prisma describes, and nothing else', () => {
  // Exits with 2 when they differ.
  execFileSync(
    'pnpm',
    'exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code'.split(
      ' ',
    ),
    { stdio: 'pipe' },
  );
});

it('refuses amounts and numbers that make no sense', async () => {
  const { place } = await collected();
  const refused: [string, string][] = [
    ['food_items_price_check', 'UPDATE food_items SET price_paise = 0'],
    ['food_variants_price_check', 'UPDATE food_variants SET price_delta_paise = -1'],
    ['food_addons_price_check', 'UPDATE food_addons SET price_paise = -1'],
    ['operating_hours_check', 'UPDATE operating_hours SET day = 7'],
    ['packaging_fee_check', 'UPDATE restaurant_branches SET packaging_fee_paise = -1'],
    ['charge_settings_amounts', 'UPDATE charge_settings SET platform_fee_paise = -1'],
    ['charge_settings_single_row', 'UPDATE charge_settings SET id = 2'],
    ['payment_settings_values', 'UPDATE payment_settings SET cash_max_paise = -1'],
    ['payment_settings_values', 'UPDATE payment_settings SET id = 2'],
    ['delivery_settings_one_row', 'UPDATE delivery_settings SET id = 2'],
    ['commission_settings_rate', 'UPDATE commission_settings SET basis_points = 10001'],
    ['restaurants_commission_rate', 'UPDATE restaurants SET commission_basis_points = -1'],
    ['payments_values', "UPDATE payments SET status = 'paid', paid_at = NULL"],
    ['delivery_assignments_amounts', 'UPDATE delivery_assignments SET collected_paise = -1'],
  ];
  for (const [rule, sql] of refused) await expect(run(sql)).rejects.toThrow(rule);

  const review = (rating: number) =>
    t.prisma.review.create({ data: { restaurantId: place.id, userId: place.ownerId, rating } });
  for (const rating of [0, 6]) await expect(review(rating)).rejects.toThrow('reviews_rating_check');
  const coupon = (kind: 'percent' | 'amount', value: number) =>
    run(
      'INSERT INTO coupons (code, kind, value, starts_at) VALUES ($1, $2::coupon_kind, $3, now())',
      `${kind}${value}`,
      kind,
      value,
    );
  await expect(coupon('percent', 101)).rejects.toThrow('coupons_value_check');
  await expect(coupon('amount', 0)).rejects.toThrow('coupons_value_check');
});

it('never lets the record of an order or its money be rewritten', async () => {
  const { kiran, jobId, code } = await collected();
  await kiran.act('complete', jobId, { code }).expect(200);

  const refused = [
    'UPDATE orders SET total_paise = total_paise + 1, subtotal_paise = subtotal_paise + 1',
    "UPDATE orders SET contact_phone = '+910000000000'",
    'UPDATE order_items SET quantity = quantity + 1, total_paise = total_paise + unit_price_paise',
    "UPDATE order_status_history SET actor = 'system'",
    'UPDATE delivery_assignments SET earned_paise = 0',
    'UPDATE commissions SET completed_at = now()',
  ];
  for (const sql of refused) await expect(run(sql)).rejects.toThrow(/cannot be changed/);
});

it('keeps one paid payment for each order, and one open trip for each partner', async () => {
  const { id, kiran } = await collected({ provider: 'razorpay' });
  await expect(
    run(
      `INSERT INTO payments (id, order_id, provider, status, amount_paise, paid_at, updated_at)
       SELECT gen_random_uuid(), order_id, 'cash', 'paid', amount_paise, now(), now()
       FROM payments WHERE order_id = $1::uuid`,
      id,
    ),
  ).rejects.toThrow('payments_one_paid_per_order');
  await expect(
    run(
      `INSERT INTO delivery_assignments (order_id, partner_id, status, pay_paise, code, expires_at)
       SELECT order_id, partner_id, 'offered', pay_paise, code, now()
       FROM delivery_assignments WHERE partner_id = $1::uuid`,
      kiran.partnerId,
    ),
  ).rejects.toThrow(/delivery_assignments_open_\w+_key/);
});

it('undoes everything when one step of a transaction fails', async () => {
  const { id } = await collected();
  const before = await t.prisma.orderStatusChange.count();
  await expect(
    t.prisma.$transaction(async (tx) => {
      await tx.order.update({ where: { id }, data: { status: 'delivered' } });
      await tx.orderStatusChange.create({
        data: { orderId: id, status: 'delivered', actor: 'rider' },
      });
      await tx.review.create({ data: { restaurantId: id, userId: id, rating: 5 } });
    }),
  ).rejects.toThrow();
  expect(await t.prisma.orderStatusChange.count()).toBe(before);
  expect((await t.prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe('picked_up');
});

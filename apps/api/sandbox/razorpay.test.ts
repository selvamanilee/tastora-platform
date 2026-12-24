import { randomUUID } from 'node:crypto';
import type { Env } from '../src/config/config.module';
import { GatewayRefusal, RazorpayGateway } from '../src/payments/payment-gateway';

// Shows that Razorpay accepts what Tastora sends, and that Tastora understands the answers.
// It leaves one unpaid test order behind. Paying needs a person, so that part is done in the app.

const DAY_MS = 24 * 60 * 60_000;

describe('Razorpay test mode', () => {
  let gateway: RazorpayGateway;

  beforeAll(() => {
    const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = process.env;
    if (!RAZORPAY_KEY_ID?.startsWith('rzp_test_') || RAZORPAY_KEY_ID === 'rzp_test_fake') {
      throw new Error('Set RAZORPAY_KEY_ID in .env to a key from Razorpay’s test mode.');
    }
    // The fake's address is left out on purpose.
    gateway = new RazorpayGateway({ RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } as Env);
  });

  it('makes an order that nobody has paid yet', async () => {
    const id = await gateway.createOrder({ receipt: randomUUID(), amountPaise: 14_630 });
    expect(id).toMatch(/^order_/);
    expect(await gateway.listOrderPayments(id)).toEqual([]);
  });

  it('reads the payments and refunds of the last week', async () => {
    const week = { from: new Date(Date.now() - 7 * DAY_MS), to: new Date() };
    const [payments, refunds] = await Promise.all([
      gateway.listPayments(week),
      gateway.listRefunds(week),
    ]);
    for (const { id } of payments) expect(id).toMatch(/^pay_/);
    for (const { id } of refunds) expect(id).toMatch(/^rfnd_/);
    console.log(`Understood ${payments.length} payments and ${refunds.length} refunds.`);
  });

  it('takes a refusal as final, not as an outage', async () => {
    const unknown = 'pay_00000000000000';
    await expect(gateway.getPayment(unknown)).rejects.toBeInstanceOf(GatewayRefusal);
    await expect(
      gateway.refund(unknown, { id: randomUUID(), amountPaise: 100 }),
    ).rejects.toBeInstanceOf(GatewayRefusal);
  });
});

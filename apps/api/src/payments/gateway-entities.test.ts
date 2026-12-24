import { gatewayPaymentSchema, gatewayRefundSchema, webhookSchema } from './gateway-entities';
import { isSigned, sign } from './signature';

const payment = {
  id: 'pay_1',
  order_id: 'order_1',
  amount: 10_000,
  currency: 'INR',
  status: 'captured',
  captured: true,
  amount_refunded: 0,
  method: 'card',
  fee: 236,
  created_at: 1_766_000_000,
};

describe('Razorpay’s payments', () => {
  it('lose their card and UPI details', () => {
    const read = gatewayPaymentSchema.parse({
      ...payment,
      card: { last4: '1111', network: 'Visa' },
      vpa: 'asha@bank',
      email: 'asha@example.com',
    });
    expect(read).toEqual({
      id: 'pay_1',
      orderId: 'order_1',
      amountPaise: 10_000,
      currency: 'INR',
      status: 'captured',
      refundedPaise: 0,
      method: 'card',
      feePaise: 236,
      failureReason: null,
      createdAt: new Date(1_766_000_000_000),
    });
  });

  it.each([
    [{ status: 'refunded', captured: true }, 'captured'],
    [{ status: 'refunded' }, 'captured'],
    // Authorized, never taken, and given back.
    [{ status: 'refunded', captured: false }, 'released'],
    [{ status: 'authorized', captured: false }, 'authorized'],
    [{ status: 'failed', captured: false }, 'failed'],
  ])('%j counts as %s', (changes, status) => {
    expect(gatewayPaymentSchema.parse({ ...payment, ...changes }).status).toBe(status);
  });
});

it('reads a refund whose empty notes are a list', () => {
  const refund = { id: 'rfnd_1', payment_id: 'pay_1', amount: 500, status: 'pending', notes: [] };
  expect(gatewayRefundSchema.parse({ ...refund, created_at: 1 })).toMatchObject({
    status: 'processing',
    receipt: null,
  });
});

it('reads events about things it does not use', () => {
  const event = { event: 'settlement.processed', payload: { settlement: { entity: {} } } };
  expect(webhookSchema.parse(event).payload).toEqual({});
});

describe('signatures', () => {
  it('match the HMAC-SHA256 test vector of RFC 4231', () => {
    expect(sign('Jefe', 'what do ya want for nothing?')).toBe(
      '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
    );
  });

  it('are refused when anything is missing or different', () => {
    const good = sign('secret', 'message');
    expect(isSigned('secret', 'message', good)).toBe(true);
    expect(isSigned('secret', 'other', good)).toBe(false);
    expect(isSigned('other', 'message', good)).toBe(false);
    expect(isSigned('secret', 'message', good.slice(1))).toBe(false);
    expect(isSigned('secret', 'message', undefined)).toBe(false);
    // Anyone can sign with an empty secret.
    expect(isSigned('', 'message', sign('', 'message'))).toBe(false);
  });
});

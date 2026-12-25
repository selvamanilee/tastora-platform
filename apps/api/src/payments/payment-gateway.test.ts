import { Logger } from '@nestjs/common';
import type { Env } from '../config/config.module';
import { GatewayRefusal, GatewayUnavailable, RazorpayGateway } from './payment-gateway';

const keys = {
  RAZORPAY_KEY_ID: 'rzp_test_1',
  RAZORPAY_KEY_SECRET: 'secret',
  RAZORPAY_WEBHOOK_SECRET: 'webhook',
};
const gateway = (env: object = keys) => new RazorpayGateway(env as Env);
const answers = (status: number, body: unknown) =>
  jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
    );

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'error').mockImplementation();
});
afterEach(() => {
  jest.restoreAllMocks();
});
const create = () => gateway().createOrder({ receipt: 'r', amountPaise: 100 });

it('is off without keys, and then calls nobody', async () => {
  const fetch = answers(200, {});
  const off = gateway({});
  expect(off.isEnabled).toBe(false);
  await expect(off.getPayment('pay_1')).rejects.toBeInstanceOf(GatewayUnavailable);
  expect(fetch).not.toHaveBeenCalled();
});

// A refusal is final. Anything else may have happened all the same, so it is asked about again.
it.each([400, 404])('takes a %d as a refusal, with Razorpay’s reason', async (status) => {
  answers(status, { error: { description: 'Too late' } });
  const error: unknown = await create().catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(GatewayRefusal);
  expect((error as Error).message).toBe('Too late');
});

it.each([
  ['wrong keys', 401, { error: { description: 'Authentication failed' } }],
  ['a limit on requests', 429, {}],
  ['trouble at Razorpay', 502, {}],
  ['a page instead of an answer', 200, '<html>'],
  ['an answer of another shape', 200, { order: 1 }],
])('does not take %s as a refusal', async (_, status, body) => {
  answers(status, body);
  await expect(create()).rejects.toBeInstanceOf(GatewayUnavailable);
});

it('does not take silence as a refusal', async () => {
  jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('timeout'));
  await expect(create()).rejects.toBeInstanceOf(GatewayUnavailable);
});

it('keeps ids inside their place in the address', async () => {
  const fetch = answers(404, {});
  await expect(gateway().getPayment('../orders?x=')).rejects.toBeInstanceOf(GatewayRefusal);
  expect(String(fetch.mock.calls[0]![0])).toBe(
    'https://api.razorpay.com/v1/payments/..%2Forders%3Fx%3D',
  );
});

it('accepts no signature when it has no secret', () => {
  expect(gateway({}).isWebhookSigned(Buffer.from('{}'), '')).toBe(false);
  expect(gateway({}).isWebhookSigned(Buffer.from('{}'), undefined)).toBe(false);
});

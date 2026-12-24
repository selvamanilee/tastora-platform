import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { checkoutScript } from './checkout-script';

export interface FakeOrder {
  id: string;
  amount: number;
  receipt: string;
}
export interface FakePayment {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
  captured: boolean;
  amount_refunded: number;
  method: string;
  fee: number | null;
  error_description: string | null;
  /** Real payments carry details like these. Tastora must not keep them. */
  vpa: string;
  created_at: number;
}
export interface FakeRefund {
  id: string;
  payment_id: string;
  amount: number;
  status: 'pending' | 'processed' | 'failed';
  receipt: string | null;
  created_at: number;
}

export interface FakeRazorpayOptions {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  /** Where events go. Without it, call `event()` and deliver them by hand. */
  webhookUrl?: string;
}

export interface FakeEvent {
  headers: Record<string, string>;
  body: string;
}

class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const newId = (kind: string) => `${kind}_${randomBytes(7).toString('hex')}`;
const now = () => Math.floor(Date.now() / 1000);
const hmac = (secret: string, message: string) =>
  createHmac('sha256', secret).update(message).digest('hex');

/**
 * The part of Razorpay that Tastora uses, for development and tests without an account. It follows
 * Razorpay's documentation, but it is not proof of how the real one behaves.
 */
export class FakeRazorpay {
  readonly orders = new Map<string, FakeOrder>();
  readonly payments = new Map<string, FakePayment>();
  readonly refunds = new Map<string, FakeRefund>();
  /** `METHOD /path` of every request, to see what was asked. */
  readonly requests: string[] = [];
  /** `down` answers nothing. `lost` does what was asked, then drops the answer. */
  mode: 'up' | 'down' | 'lost' = 'up';
  /** What becomes of a refund at once. Real ones often take days. */
  refundStatus: FakeRefund['status'] = 'processed';
  private readonly idempotent = new Map<string, { body: string; refund: FakeRefund }>();
  private readonly server: Server;

  constructor(private readonly options: FakeRazorpayOptions) {
    this.server = createServer((request, response) => {
      void this.answer(request).then(
        ({ status, body, type }) => {
          if (this.mode !== 'up') return request.socket.destroy();
          response.writeHead(status, {
            'content-type': type,
            'access-control-allow-origin': '*',
          });
          response.end(body);
        },
        () => request.socket.destroy(),
      );
    });
  }

  async listen(port = 0): Promise<string> {
    await new Promise<void>((resolve) => this.server.listen(port, resolve));
    return this.url;
  }

  get url(): string {
    return `http://localhost:${(this.server.address() as AddressInfo).port}`;
  }

  async close(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  reset(): void {
    for (const store of [this.orders, this.payments, this.refunds, this.idempotent]) store.clear();
    this.requests.length = 0;
    this.mode = 'up';
    this.refundStatus = 'processed';
  }

  /** Someone tries to pay. Sends no event. */
  pay(orderId: string | null, changes: Partial<FakePayment> = {}): FakePayment {
    const status = changes.status ?? 'captured';
    const amount = changes.amount ?? (orderId ? this.orders.get(orderId)?.amount : undefined);
    if (amount === undefined) throw new Refusal(400, 'The id provided does not exist');
    const payment: FakePayment = {
      id: newId('pay'),
      order_id: orderId,
      amount,
      currency: 'INR',
      status,
      captured: status === 'captured',
      amount_refunded: 0,
      method: 'upi',
      fee: status === 'captured' ? Math.round(amount * 0.0236) : null,
      error_description: status === 'failed' ? 'Payment was not completed on time.' : null,
      vpa: 'someone@examplebank',
      created_at: now(),
      ...changes,
    };
    this.payments.set(payment.id, payment);
    return payment;
  }

  /** What checkout.js gives the browser. */
  signCheckout({ id, order_id }: Pick<FakePayment, 'id' | 'order_id'>) {
    return {
      razorpay_payment_id: id,
      razorpay_order_id: order_id,
      razorpay_signature: hmac(this.options.keySecret, `${order_id}|${id}`),
    };
  }

  /** A signed event, as Razorpay would send it. */
  event(type: string, entities: { payment?: FakePayment; refund?: FakeRefund }): FakeEvent {
    const body = JSON.stringify({
      entity: 'event',
      event: type,
      contains: Object.keys(entities),
      payload: Object.fromEntries(
        Object.entries(entities).map(([name, entity]) => [name, { entity }]),
      ),
      created_at: now(),
    });
    return {
      body,
      headers: {
        'content-type': 'application/json',
        'x-razorpay-event-id': newId('evt'),
        'x-razorpay-signature': hmac(this.options.webhookSecret, body),
      },
    };
  }

  private deliver(type: string, entities: Parameters<FakeRazorpay['event']>[1]): void {
    if (!this.options.webhookUrl) return;
    const { headers, body } = this.event(type, entities);
    fetch(this.options.webhookUrl, { method: 'POST', headers, body }).catch((error: unknown) =>
      console.error(`Event ${type} not delivered:`, error),
    );
  }

  private async answer(request: IncomingMessage) {
    const { pathname, searchParams } = new URL(request.url ?? '/', 'http://fake');
    const body = await readBody(request);
    if (this.mode === 'down') return json(503, {});
    if (pathname === '/v1/checkout.js') {
      return { status: 200, type: 'text/javascript', body: checkoutScript(this.url) };
    }
    try {
      if (pathname === '/fake/pay') return json(200, this.payInBrowser(body));
      this.requests.push(`${request.method} ${pathname}`);
      const { keyId, keySecret } = this.options;
      const expected = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
      if (request.headers.authorization !== expected) {
        throw new Refusal(401, 'Authentication failed');
      }
      const key = request.headers['x-refund-idempotency'];
      return json(200, this.route(`${request.method} ${pathname}`, searchParams, body, key));
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      return json(error.status, {
        error: { code: 'BAD_REQUEST_ERROR', description: error.message },
      });
    }
  }

  private route(
    path: string,
    query: URLSearchParams,
    body: string,
    idempotencyKey: string | string[] | undefined,
  ): unknown {
    const id = path.split('/')[3] ?? '';
    if (path === 'POST /v1/orders') return this.createOrder(JSON.parse(body));
    if (path === 'GET /v1/payments') return page(this.payments, query);
    if (path === 'GET /v1/refunds') return page(this.refunds, query);
    if (/^GET \/v1\/orders\/\w+\/payments$/.test(path)) {
      get(this.orders, id);
      return list([...this.payments.values()].filter((p) => p.order_id === id));
    }
    if (/^GET \/v1\/payments\/\w+$/.test(path)) return get(this.payments, id);
    if (/^GET \/v1\/refunds\/\w+$/.test(path)) return get(this.refunds, id);
    if (/^GET \/v1\/payments\/\w+\/refunds$/.test(path)) {
      return list([...this.refunds.values()].filter((r) => r.payment_id === id));
    }
    if (/^POST \/v1\/payments\/\w+\/refund$/.test(path)) {
      return this.createRefund(get(this.payments, id), body, String(idempotencyKey ?? ''));
    }
    throw new Refusal(404, 'The requested URL was not found on the server.');
  }

  private createOrder(input: { amount: number; currency: string; receipt: string }) {
    if (!(input.amount >= 100)) throw new Refusal(400, 'Order amount less than minimum amount');
    if (input.currency !== 'INR') throw new Refusal(400, 'Currency is not supported');
    if (input.receipt.length > 40)
      throw new Refusal(400, 'The receipt may not be over 40 characters');
    const order = { id: newId('order'), amount: input.amount, receipt: input.receipt };
    this.orders.set(order.id, order);
    return { ...order, entity: 'order', status: 'created' };
  }

  private createRefund(payment: FakePayment, body: string, key: string): FakeRefund {
    if (key && !/^[\w-]{10,}$/.test(key)) throw new Refusal(400, 'Invalid idempotency key');
    const earlier = this.idempotent.get(key);
    if (earlier) {
      if (earlier.body === body) return earlier.refund;
      throw new Refusal(400, 'Different request body with the same idempotency key');
    }
    const input = JSON.parse(body) as { amount: number; receipt?: string };
    if (!payment.captured) throw new Refusal(400, 'The payment status should be captured');
    if (input.amount > payment.amount - payment.amount_refunded) {
      throw new Refusal(400, 'The total refund amount is greater than the refund payment amount');
    }
    const refund = this.refund(payment, input.amount, input.receipt ?? null);
    if (key) this.idempotent.set(key, { body, refund });
    return refund;
  }

  /** Also what someone does in Razorpay's dashboard, which leaves no receipt. */
  refund(payment: FakePayment, amount: number, receipt: string | null = null): FakeRefund {
    const refund: FakeRefund = {
      id: newId('rfnd'),
      payment_id: payment.id,
      amount,
      status: this.refundStatus,
      receipt,
      created_at: now(),
    };
    if (refund.status !== 'failed') payment.amount_refunded += amount;
    if (payment.amount_refunded === payment.amount) payment.status = 'refunded';
    this.refunds.set(refund.id, refund);
    this.deliver(`refund.${refund.status === 'pending' ? 'created' : refund.status}`, {
      payment,
      refund,
    });
    return refund;
  }

  private payInBrowser(body: string): unknown {
    const { orderId, outcome } = JSON.parse(body) as {
      orderId: string;
      outcome: 'captured' | 'failed';
    };
    const payment = this.pay(orderId, { status: outcome });
    this.deliver(`payment.${outcome}`, { payment });
    return outcome === 'failed'
      ? { error: { code: 'BAD_REQUEST_ERROR', description: payment.error_description } }
      : this.signCheckout(payment);
  }
}

function get<T>(store: Map<string, T>, id: string): T {
  const found = store.get(id);
  if (!found) throw new Refusal(400, 'The id provided does not exist');
  return found;
}

const list = (items: unknown[]) => ({ entity: 'collection', count: items.length, items });

function page(store: Map<string, { created_at: number }>, query: URLSearchParams) {
  const number = (name: string, fallback: number) => Number(query.get(name) ?? fallback);
  const [count, skip] = [number('count', 10), number('skip', 0)];
  if (count > 100) throw new Refusal(400, 'The count may not be greater than 100');
  const [from, to] = [number('from', 0), number('to', Infinity)];
  return list(
    [...store.values()]
      .filter((item) => item.created_at >= from && item.created_at <= to)
      .reverse()
      .slice(skip, skip + count),
  );
}

const json = (status: number, body: unknown) => ({
  status,
  type: 'application/json',
  body: JSON.stringify(body),
});

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
}

/** Settings for a fake, never those of an account. */
export const fakeRazorpayKeys = () => ({
  keyId: 'rzp_test_fake',
  keySecret: randomUUID(),
  webhookSecret: randomUUID(),
});

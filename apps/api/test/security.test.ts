import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { deliveryTools } from './delivery-support';
import { bodyFor, type Endpoint, endpointsOf } from './openapi';
import { CHARGES, errorCode, orderingTools } from './ordering-support';
import { PASSWORD, startApp, type TestApp } from './support';

let t: TestApp;
let endpoints: Endpoint[];
const tools = orderingTools(() => t);
const { rider, collected } = deliveryTools(() => t, tools);

beforeAll(async () => {
  t = await startApp();
  const { body } = await request(t.app.getHttpServer()).get('/api/docs-json').expect(200);
  endpoints = endpointsOf(body);
});
beforeEach(async () => {
  await t.reset();
  await t.prisma.place.deleteMany();
  await t.prisma.chargeSettings.update({ where: { id: 1 }, data: CHARGES });
});
afterAll(() => t.close());

type Browser = Pick<ReturnType<TestApp['client']>, 'send'>;
const fill = (path: string, id: string) =>
  path
    .replace('{name}', 'orders')
    .replace('{role}', 'support_agent')
    .replace('{kind}', 'order_accepted')
    .replace('{type}', 'fssai_license')
    .replace(/\{\w+\}/g, id);

/** Everything a visitor may use without a session, so not `post /auth/refresh`. A new endpoint is closed unless it is added here. */
const PUBLIC = [
  'get /cuisines',
  'get /health',
  'get /health/ready',
  'get /health/status',
  'get /images/{id}',
  'get /places',
  'get /places/nearest',
  'get /restaurants',
  'get /restaurants/{id}',
  'get /restaurants/{id}/menu',
  'get /restaurants/{id}/reviews',
  'get /search/dishes',
  'get /search/suggestions',
  'post /auth/login',
  'post /auth/logout',
  'post /auth/register',
  'post /auth/send-otp',
  'post /auth/verify-otp',
  'post /payments/webhook/razorpay',
];

describe('every endpoint', () => {
  it('is closed to visitors, unless it is meant for them', async () => {
    const open: string[] = [];
    for (const { name, method, path } of endpoints) {
      await t.redis.flushdb();
      const response = await t
        .client()
        .send(method, fill(path, randomUUID()), method === 'get' ? undefined : {});
      if (errorCode(response) !== 'UNAUTHENTICATED') open.push(name);
    }
    expect(open.sort()).toEqual(PUBLIC);
  });

  it('answers strange input with an error of the sender, never of the server', async () => {
    const [place, asha, kiran] = [await tools.kitchen(), await tools.customer(), await rider()];
    const portal = await place.portal();
    const admin = await t.staff('admin');
    const broken: string[] = [];
    // Each is text that some layer below is known to choke on.
    const texts = {
      'a zero byte': 'a\u0000b',
      'half a character': 'a\ud800b',
      quotes: `'";--$$\\%_{}[]<script>`,
      'long text': 'x'.repeat(50_000),
    };
    const bodies = (schema: Endpoint['body']): [string, unknown][] => [
      ...Object.entries(texts).map(([label, text]): [string, unknown] => [
        label,
        bodyFor(schema ?? {}, text),
      ]),
      ['nothing', undefined],
      ['a list', []],
      ['another kind of value', { id: { $gt: '' }, __proto__: null, name: 1, items: 'x' }],
    ];
    const try_ = async (
      person: Browser,
      { name, method }: Endpoint,
      url: string,
      label: string,
      body?: unknown,
    ) => {
      const response = await person.send(method, url, body as object);
      if (response.status >= 500 && errorCode(response) !== 'PAYMENTS_UNAVAILABLE') {
        broken.push(`${name}: ${label} gives ${response.status}`);
      }
    };

    for (const endpoint of endpoints) {
      const { name, method, path, query, body } = endpoint;
      // These would end the session that the test uses.
      if (name === 'post /auth/logout') continue;
      await t.redis.flushdb();
      const person = path.startsWith('/admin')
        ? admin
        : path.startsWith('/restaurant/')
          ? portal
          : path.startsWith('/delivery/')
            ? kiran
            : asha;
      const url = fill(path, place.naan.foodItemId);
      if (path.includes('{')) {
        for (const id of ['%00', '..%2f..%2fetc%2fpasswd', "1'--", 'x'.repeat(3000)]) {
          await try_(person, endpoint, path.replace(/\{\w+\}/g, id), `the id ${id.slice(0, 20)}`);
        }
      }
      for (const field of query) {
        for (const value of ['%00', '%ED%A0%80', '-1', '1e400', '%25%27%3B--', '9'.repeat(30)]) {
          await try_(person, endpoint, `${url}?${field}=${value}`, `${field}=${value}`);
        }
        await try_(person, endpoint, `${url}?${field}=1&${field}[a]=2`, `two of ${field}`);
      }
      if (method === 'get') continue;
      for (const [label, value] of bodies(body)) await try_(person, endpoint, url, label, value);
    }
    expect(broken).toEqual([]);
  }, 90_000);

  it('keeps strangers away from what belongs to others', async () => {
    const order = await collected();
    const { asha, place, kiran, jobId } = order;
    const { body: ticket } = await asha
      .send('post', '/support/tickets', {
        topic: 'order',
        orderId: order.id,
        subject: 'My order',
        message: 'Where is my food?',
      })
      .expect(201);
    const row = await t.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { payments: true, items: true },
    });
    const address = await t.prisma.address.findFirstOrThrow({ where: { userId: asha.id } });
    const session = await t.prisma.session.findFirstOrThrow({ where: { userId: asha.id } });
    const category = await t.prisma.menuCategory.findFirstOrThrow({
      where: { restaurantId: place.id },
    });
    const theirs = [
      order.id,
      jobId,
      ticket.id,
      address.id,
      session.id,
      category.id,
      kiran.partnerId,
      place.branchId,
      place.naan.foodItemId,
      row.payments[0]!.id,
    ];

    // Another customer, another restaurant's owner and another delivery partner.
    const [mallory, rival, other] = [
      await tools.customer(),
      await tools.kitchen('Rival'),
      await rider(),
    ];
    const strangers: [Browser, RegExp][] = [
      [mallory, /./],
      [await rival.portal(), /^\/restaurant|^\/support|^\/auth/],
      [other, /^\/delivery|^\/support|^\/auth/],
    ];
    const before = await snapshot();
    const reached: string[] = [];
    for (const { name, method, path, body } of endpoints) {
      if (!path.includes('{') || path.startsWith('/admin') || PUBLIC.includes(name)) continue;
      // Anyone may like, reach reviews of and rate a public restaurant, by its own id.
      if (/^\/(favourites|restaurants)\//.test(path)) continue;
      await t.redis.flushdb();
      for (const [person, area] of strangers) {
        if (!area.test(path)) continue;
        for (const id of theirs) {
          const value = method === 'get' ? undefined : (bodyFor(body ?? {}, 'other') as object);
          const { status } = await person.send(method, fill(path, id), value);
          if (status < 400) reached.push(`${name} ${id}`);
        }
      }
    }
    expect(reached).toEqual([]);
    expect(await snapshot()).toEqual(before);

    async function snapshot() {
      return {
        order: await t.prisma.order.findUnique({
          where: { id: order.id },
          include: { payments: true, deliveries: true, history: true },
        }),
        address: await t.prisma.address.findUnique({ where: { id: address.id } }),
        ticket: await t.prisma.supportTicket.findUnique({
          where: { id: ticket.id },
          include: { messages: true },
        }),
        item: await t.prisma.foodItem.findUnique({ where: { id: place.naan.foodItemId } }),
        branch: await t.prisma.restaurantBranch.findUnique({ where: { id: place.branchId } }),
        category: await t.prisma.menuCategory.findUnique({ where: { id: category.id } }),
      };
    }
  }, 60_000);
});

describe('access tokens', () => {
  it('are refused when they were made or changed by someone else', async () => {
    const asha = t.client();
    const { user, accessToken } = await asha.register('asha@example.com');
    const ravi = await t.client().register('ravi@example.com');
    const jwt = t.app.get(JwtService);
    const claims = jwt.decode<{ sub: string; sid: string }>(accessToken);
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const [header, payload, signature] = accessToken.split('.') as [string, string, string];
    const forged = {
      unsigned: `${part({ alg: 'none', typ: 'JWT' })}.${payload}.`,
      'signed with another secret': new JwtService({ secret: 'x'.repeat(40) }).sign({
        sub: user.id,
        sid: claims.sid,
      }),
      'about someone else': `${header}.${part({ ...claims, sub: ravi.user.id })}.${signature}`,
      // Even a real signature does not join a person to another's session.
      'for another person’s session': jwt.sign({ sub: ravi.user.id, sid: claims.sid }),
      expired: jwt.sign({ sub: user.id, sid: claims.sid }, { expiresIn: -1 }),
      'without a session': jwt.sign({ sub: user.id }),
    };
    for (const [how, token] of Object.entries(forged)) {
      const visitor = t.client();
      visitor.useToken(token);
      const response = await visitor.send('get', '/auth/me');
      expect([how, response.status]).toEqual([how, 401]);
    }
    await asha.send('get', '/auth/me').expect(200);
  });
});

describe('answers', () => {
  it('carry the headers that protect browsers, and do not name the software', async () => {
    const { headers } = await t.client().send('get', '/health').expect(200);
    expect(headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
      'content-security-policy': expect.stringContaining("default-src 'self'"),
      'strict-transport-security': expect.stringContaining('max-age='),
    });
    expect(headers).not.toHaveProperty('x-powered-by');
  });

  it('never contain a password, its hash or a token’s hash', async () => {
    const asha = t.client();
    const { user } = await asha.register('asha@example.com');
    const admin = await t.staff('admin');
    const { passwordHash } = await t.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    for (const [person, path] of [
      [asha, '/auth/me'],
      [asha, '/auth/sessions'],
      [admin, '/admin/users'],
      [admin, `/admin/users/${user.id}`],
      [admin, '/admin/audit-log'],
    ] as const) {
      const { text } = await person.send('get', path).expect(200);
      expect(text).not.toMatch(/argon2|passwordHash|tokenHash/);
      expect(text).not.toContain(passwordHash);
      expect(text).not.toContain(PASSWORD);
    }
  });

  it('refuse a body that is too large', async () => {
    const { status } = await t.client().send('post', '/auth/login', {
      email: 'asha@example.com',
      password: 'x'.repeat(2_000_000),
    });
    expect(status).toBe(413);
  });
});

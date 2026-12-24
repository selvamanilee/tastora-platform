import { randomUUID } from 'node:crypto';
import { type RolePermissions, STAFF_PERMISSIONS, type StaffPermission } from '@tastora/types';
import request from 'supertest';
import { errorCode } from './ordering-support';
import { startApp, type TestApp } from './support';

let t: TestApp;
beforeAll(async () => {
  t = await startApp();
});
beforeEach(() => t.reset());
afterAll(() => t.close());

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Rule = StaffPermission | 'any' | 'admin';

/** Who may use each endpoint for staff. An endpoint that is not here fails the first test. */
const RULES: Record<string, Rule> = {
  'get /admin/dashboard': 'any',
  'get /admin/analytics': 'reports:read',
  'get /admin/finance': 'reports:read',
  'get /admin/messages': 'messages:manage',
  'get /admin/messages/health': 'messages:manage',
  'get /admin/messages/templates': 'messages:manage',
  'put /admin/messages/templates/{kind}': 'messages:manage',
  'post /admin/messages/{id}/retry': 'messages:manage',
  'get /admin/exports/{name}': 'reports:read',
  'get /admin/orders': 'orders:read',
  'get /admin/orders/{id}': 'orders:read',
  'post /admin/orders/{id}/cancel': 'orders:manage',
  'post /admin/orders/{id}/release-partner': 'orders:manage',
  'post /admin/orders/{id}/finish': 'orders:manage',
  'get /admin/users': 'users:read',
  'get /admin/users/{id}': 'users:read',
  'post /admin/users/{id}/suspend': 'users:suspend',
  'post /admin/users/{id}/reinstate': 'users:suspend',
  'put /admin/users/{id}/roles': 'admin',
  'get /admin/permissions': 'admin',
  'put /admin/permissions/{role}': 'admin',
  'get /admin/branches': 'restaurants:read',
  'put /admin/branches/{id}/accepting-orders': 'restaurants:review',
  'get /admin/reviews': 'reviews:moderate',
  'post /admin/reviews/{id}/hide': 'reviews:moderate',
  'post /admin/reviews/{id}/show': 'reviews:moderate',
  'get /admin/commissions': 'settlements:read',
  'get /admin/settlements': 'settlements:read',
  'get /admin/settlements/due': 'settlements:read',
  'get /admin/settlements/{id}': 'settlements:read',
  'post /admin/settlements': 'settlements:manage',
  'post /admin/settlements/{id}/pay': 'settlements:manage',
  'post /admin/settlements/{id}/cancel': 'settlements:manage',
  'post /admin/restaurants/{id}/adjustments': 'settlements:manage',
  'get /admin/partner-balances': 'settlements:read',
  'post /admin/delivery-partners/{id}/transfers': 'settlements:manage',
  'get /admin/support/tickets': 'support:work',
  'get /admin/support/tickets/{id}': 'support:work',
  'post /admin/support/tickets/{id}/messages': 'support:work',
  'patch /admin/support/tickets/{id}': 'support:work',
  'get /admin/audit-log': 'audit:read',
  'get /admin/charges': 'charges:manage',
  'get /admin/commission-rates': 'charges:manage',
  'get /admin/commission-settings': 'charges:manage',
  'get /admin/coupons': 'coupons:manage',
  'get /admin/cuisines': 'cuisines:manage',
  'get /admin/delivery-partners': 'delivery-partners:read',
  'get /admin/delivery-partners/{id}': 'delivery-partners:read',
  'get /admin/delivery-pay': 'charges:manage',
  'get /admin/payment-settings': 'charges:manage',
  'get /admin/payments': 'payments:read',
  'get /admin/payments/{id}': 'payments:read',
  'get /admin/reconciliations': 'payments:read',
  'get /admin/reconciliations/{id}': 'payments:read',
  'get /admin/refunds': 'payments:read',
  'get /admin/restaurants': 'restaurants:read',
  'get /admin/restaurants/{id}': 'restaurants:read',
  'patch /admin/coupons/{id}': 'coupons:manage',
  'post /admin/coupons': 'coupons:manage',
  'post /admin/cuisines': 'cuisines:manage',
  'post /admin/delivery-partners/{id}/approve': 'delivery-partners:review',
  'post /admin/delivery-partners/{id}/reinstate': 'delivery-partners:review',
  'post /admin/delivery-partners/{id}/reject': 'delivery-partners:review',
  'post /admin/delivery-partners/{id}/suspend': 'delivery-partners:review',
  'post /admin/restaurants/{id}/approve': 'restaurants:review',
  'post /admin/restaurants/{id}/reinstate': 'restaurants:review',
  'post /admin/restaurants/{id}/reject': 'restaurants:review',
  'post /admin/restaurants/{id}/suspend': 'restaurants:review',
  'put /admin/charges': 'charges:manage',
  'put /admin/commission-settings': 'charges:manage',
  'put /admin/delivery-partners/{id}/documents/{documentId}/review': 'delivery-partners:review',
  'put /admin/payment-settings': 'charges:manage',
  'put /admin/restaurants/{id}/documents/{documentId}/review': 'restaurants:review',
  'patch /admin/cuisines/{id}': 'cuisines:manage',
  'post /admin/delivery-partners/{id}/documents/{documentId}/open': 'delivery-partners:review',
  'post /admin/restaurants/{id}/documents/{documentId}/open': 'restaurants:review',
  'post /admin/reconciliations': 'payments:manage',
  'put /admin/delivery-pay': 'charges:manage',
  'put /admin/restaurants/{id}/commission': 'charges:manage',
  'post /payments/{id}/refund': 'payments:manage',
};

const routes = async (): Promise<string[]> => {
  const { body } = await request(t.app.getHttpServer()).get('/api/docs-json').expect(200);
  return Object.entries(body.paths as Record<string, object>)
    .filter(([path]) => path.startsWith('/api/v1/admin/'))
    .flatMap(([path, methods]) =>
      Object.keys(methods).map((method) => `${method} ${path.replace('/api/v1', '')}`),
    );
};
const call = (person: Pick<ReturnType<TestApp['client']>, 'send'>, route: string) => {
  const [method, path] = route.split(' ') as [Method, string];
  const url = path
    .replace('{name}', 'orders')
    .replace('{role}', 'support_agent')
    .replace(/\{\w+\}/g, randomUUID());
  return person.send(method, url, method === 'get' ? undefined : {});
};

describe('who may do what', () => {
  it('names a rule for every endpoint', async () => {
    const known = Object.keys(RULES).filter((route) => route.includes(' /admin/'));
    expect((await routes()).sort()).toEqual(known.sort());
  });

  it('refuses everyone who has no staff role', async () => {
    const asha = t.client();
    const { user } = await asha.register('asha@example.com');
    await t.giveRoles(user.id, ['restaurant_owner', 'delivery_partner']);
    const [kitchen, rider] = [t.client('partner'), t.client('delivery')];
    await kitchen.login('asha@example.com');
    await rider.login('asha@example.com');
    for (const route of Object.keys(RULES)) {
      expect([route, (await call(t.client('admin'), route)).status]).toEqual([route, 401]);
      for (const person of [asha, kitchen, rider]) {
        expect([route, (await call(person, route)).status]).toEqual([route, 403]);
      }
    }
  }, 30_000);

  it('opens an endpoint with its own permission only', async () => {
    const agent = await t.staff('support_agent');
    for (const permission of STAFF_PERMISSIONS) {
      await t.allow('support_agent', [permission]);
      for (const [route, rule] of Object.entries(RULES)) {
        const { status } = await call(agent, route);
        expect(status).toBeLessThan(500);
        expect([permission, route, status !== 403]).toEqual([
          permission,
          route,
          rule === 'any' || rule === permission,
        ]);
      }
    }
    await t.allow('support_agent', []);
    expect((await call(agent, 'get /admin/dashboard')).status).toBe(403);
  }, 60_000);

  it('lets an administrator do everything', async () => {
    const admin = await t.staff('admin');
    for (const route of Object.keys(RULES)) {
      const { status } = await call(admin, route);
      expect([route, [200, 201, 400, 404].includes(status)]).toEqual([route, true]);
    }
  });
});

describe('changing what a role may do', () => {
  it('starts each role with what its work needs', async () => {
    const admin = await t.staff('admin');
    await t.staff('finance_manager');
    const { body } = await admin.send('get', '/admin/permissions').expect(200);
    const roles = body as RolePermissions[];
    expect(roles.map(({ role, people }) => [role, people])).toEqual([
      ['support_agent', 0],
      ['operations_manager', 0],
      ['finance_manager', 1],
    ]);
    const [support, operations, finance] = roles.map(({ permissions }) => permissions);
    expect(support).toContain('support:work');
    expect(support).not.toContain('payments:manage');
    expect(operations).toContain('orders:manage');
    expect(operations).not.toContain('settlements:manage');
    expect(finance).toContain('settlements:manage');
    expect(finance).not.toContain('users:suspend');
  });

  it('applies at once, and is recorded', async () => {
    const admin = await t.staff('admin');
    const agent = await t.staff('support_agent');
    await agent.send('get', '/admin/audit-log').expect(403);
    const { body } = await admin
      .send('put', '/admin/permissions/support_agent', {
        permissions: ['support:work', 'audit:read', 'audit:read'],
      })
      .expect(200);
    expect(body).toEqual({
      role: 'support_agent',
      permissions: ['support:work', 'audit:read'],
      people: 1,
    });
    const log = await agent.send('get', '/admin/audit-log').expect(200);
    expect(log.body.items[0]).toMatchObject({
      action: 'role.permissions_changed',
      actorId: admin.id,
      details: { role: 'support_agent', added: ['audit:read'] },
    });
    await agent.send('get', '/admin/orders').expect(403);
  });

  it('refuses rights that only administrators have, and changes without sight', async () => {
    const admin = await t.staff('admin');
    const set = (role: string, permissions: string[]) =>
      admin.send('put', `/admin/permissions/${role}`, { permissions });
    await set('support_agent', ['users:manage-roles']).expect(400);
    await set('support_agent', ['permissions:manage']).expect(400);
    await set('support_agent', ['orders:manage']).expect(400);
    await set('admin', []).expect(400);
    await set('customer', ['orders:read']).expect(400);
  });
});

describe('suspending an account', () => {
  const REASON = { reason: 'Ordered with stolen cards.' };

  it('signs the person out everywhere, and lets them back in later', async () => {
    const admin = await t.staff('operations_manager');
    const asha = t.client();
    const { user } = await asha.register('asha@example.com');
    const { body } = await admin
      .send('post', `/admin/users/${user.id}/suspend`, REASON)
      .expect(200);
    expect(body).toMatchObject({ status: 'suspended', statusReason: REASON.reason });
    await asha.send('get', '/auth/me').expect(401);
    await expect(asha.login('asha@example.com')).rejects.toThrow();

    const list = await admin.send('get', '/admin/users?status=suspended').expect(200);
    expect(list.body.items.map(({ id }: { id: string }) => id)).toEqual([user.id]);

    await admin.send('post', `/admin/users/${user.id}/reinstate`).expect(200);
    await asha.login('asha@example.com');
    const log = await t.prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } });
    expect(log.map(({ action, details }) => [action, details])).toEqual([
      ['user.suspended', REASON],
      ['user.reinstated', {}],
    ]);
  });

  it('never reaches administrators, colleagues or yourself', async () => {
    const boss = await t.staff('admin');
    const manager = await t.staff('operations_manager');
    const agent = await t.staff('support_agent');
    const suspend = (by: typeof boss, id: string) =>
      by.send('post', `/admin/users/${id}/suspend`, REASON);
    expect(errorCode(await suspend(boss, boss.id).expect(403))).toBe('OWN_ACCOUNT');
    expect(errorCode(await suspend(manager, boss.id).expect(403))).toBe('IS_ADMIN');
    expect(errorCode(await suspend(manager, agent.id).expect(403))).toBe('IS_STAFF');
    await suspend(boss, agent.id).expect(200);
    await agent.send('get', '/admin/users').expect(401);
    await suspend(boss, randomUUID()).expect(404);
    await boss.send('post', `/admin/users/${agent.id}/suspend`, {}).expect(400);
  });
});

import { userPageSchema } from '@tastora/schemas';
import type { Role } from '@tastora/types';
import { startApp } from './support';

describe('user administration', () => {
  let t: Awaited<ReturnType<typeof startApp>>;

  beforeAll(async () => {
    t = await startApp();
  });
  beforeEach(() => t.reset());
  afterAll(() => t.app.close());

  /** Registers an account, gives it roles directly in the database, and signs in to the admin app. */
  async function staff(role: Role, email = `${role}@example.com`) {
    const { user } = await t.client().register(email, role);
    await t.giveRoles(user.id, [role]);
    const browser = t.client('admin');
    await browser.login(email);
    return { ...browser, id: user.id };
  }

  it('is closed to visitors and customers', async () => {
    await t.client('admin').send('get', '/admin/users').expect(401);
    const customer = t.client();
    await customer.register('asha@example.com');
    await customer.send('get', '/admin/users').expect(403);
  });

  it('does not let a customer into the admin app', async () => {
    await t.client().register('asha@example.com');
    await expect(t.client('admin').login('asha@example.com')).rejects.toThrow('APP_NOT_ALLOWED');
  });

  it('gives an administrator no special rights in the customer app', async () => {
    await staff('admin');
    const browser = t.client('customer');
    const { user } = await browser.login('admin@example.com');
    expect(user).toMatchObject({ roles: ['admin', 'customer'], permissions: [] });
    await browser.send('get', '/admin/users').expect(403);
  });

  it('searches and pages through users', async () => {
    const admin = await staff('admin');
    await t.client().register('ravi@example.com', 'Ravi');
    await t.client().register('meera@example.com', 'Meera');

    const found = await admin.send('get', '/admin/users?search=RAVI').expect(200);
    expect(userPageSchema.parse(found.body)).toMatchObject({ total: 1, items: [{ name: 'Ravi' }] });
    expect(found.text).not.toContain('argon2');

    const second = await admin.send('get', '/admin/users?pageSize=2&page=2').expect(200);
    expect(second.body).toMatchObject({ total: 3, page: 2, items: [{ name: 'admin' }] });
    await admin.send('get', '/admin/users?pageSize=5000').expect(400);
  });

  it('lets support look but not change roles', async () => {
    const support = await staff('support_agent');
    await support.send('get', '/admin/users').expect(200);
    const { user } = await t.client().register('ravi@example.com');
    await support.send('put', `/admin/users/${user.id}/roles`, { roles: ['admin'] }).expect(403);
  });

  it('changes roles at once and records who did it', async () => {
    const admin = await staff('admin');
    const ravi = t.client();
    const { user } = await ravi.register('ravi@example.com');

    const roles = ['customer', 'support_agent'];
    const response = await admin
      .send('put', `/admin/users/${user.id}/roles`, { roles })
      .expect(200);
    expect(response.body.roles).toEqual(roles);

    const raviAdmin = t.client('admin');
    await raviAdmin.login('ravi@example.com');
    await raviAdmin.send('get', '/admin/users').expect(200);
    await admin.send('put', `/admin/users/${user.id}/roles`, { roles: ['customer'] }).expect(200);
    // Same access token as before: the new roles apply immediately.
    await raviAdmin.send('get', '/admin/users').expect(403);

    const log = await t.prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } });
    expect(log).toHaveLength(2);
    expect(log[0]).toMatchObject({
      actorId: admin.id,
      action: 'user.roles_changed',
      entityId: user.id,
      details: { before: ['customer'], after: roles },
    });
  });

  it('never lets anyone change their own roles', async () => {
    const admin = await staff('admin');
    const response = await admin.send('put', `/admin/users/${admin.id}/roles`, { roles: [] });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('OWN_ROLES');
  });

  it('keeps an administrator when two remove each other at the same moment', async () => {
    const [a, b] = [await staff('admin', 'a@example.com'), await staff('admin', 'b@example.com')];
    const statuses = await Promise.all([
      a.send('put', `/admin/users/${b.id}/roles`, { roles: [] }).then((r) => r.status),
      b.send('put', `/admin/users/${a.id}/roles`, { roles: [] }).then((r) => r.status),
    ]);
    expect(statuses.sort()).toEqual([200, 403]);
    expect(await t.prisma.userRole.count({ where: { role: { name: 'admin' } } })).toBe(1);
  });
});

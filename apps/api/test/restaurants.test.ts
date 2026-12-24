import {
  addDocument,
  approve,
  BRANCH,
  completeSetup,
  owner,
  PDF,
  picture,
  upload,
} from './restaurant-support';
import { startApp } from './support';

const NOBODY = '00000000-0000-4000-8000-000000000000';

describe('restaurants', () => {
  let t: Awaited<ReturnType<typeof startApp>>;

  beforeAll(async () => {
    t = await startApp();
  });
  beforeEach(() => t.reset());
  afterAll(() => t.app.close());

  describe('registration', () => {
    it('creates a draft and makes its creator an owner', async () => {
      const partner = await owner(t, 'Annapurna Café');
      expect(partner.restaurant).toMatchObject({
        slug: 'annapurna-cafe',
        status: 'draft',
        gstin: null,
        cuisines: [{ name: 'South Indian' }],
        missing: ['branch', 'hours', 'documents', 'menu'],
      });
      await partner.send('get', '/restaurant/profile').expect(200);
      const log = await t.prisma.auditLog.findMany();
      expect(log).toMatchObject([{ action: 'restaurant.registered', actorId: partner.userId }]);
    });

    it('allows one restaurant per account, and gives equal names different addresses', async () => {
      const first = await owner(t);
      const again = await first.send('post', '/restaurant/onboarding', {
        name: 'Second',
        cuisineIds: [first.cuisine.id],
        fssaiNumber: '12345678901234',
      });
      expect([again.status, again.body.error.code]).toEqual([409, 'RESTAURANT_EXISTS']);
      const other = await owner(t, 'Annapurna', 'other@example.com');
      expect(other.restaurant.slug).toMatch(/^annapurna-[0-9a-f]{6}$/);
    });

    it('does not give the role back to someone who lost it', async () => {
      const partner = await owner(t);
      await t.prisma.userRole.deleteMany({
        where: { userId: partner.userId, role: { name: 'restaurant_owner' } },
      });
      await partner
        .send('post', '/restaurant/onboarding', {
          name: 'Again',
          cuisineIds: [partner.cuisine.id],
          fssaiNumber: '12345678901234',
        })
        .expect(409);
      await partner.send('get', '/restaurant/profile').expect(403);
    });

    it('checks the details', async () => {
      const partner = t.client('partner');
      await partner.register('asha@example.com');
      const response = await partner.send('post', '/restaurant/onboarding', {
        name: ' ',
        cuisineIds: [],
        fssaiNumber: '123',
        gstin: 'nope',
        status: 'approved',
      });
      expect(response.status).toBe(400);
      expect(response.body.error.details).toHaveLength(5);
      const unknown = await partner.send('post', '/restaurant/onboarding', {
        name: 'Annapurna',
        cuisineIds: [NOBODY],
        fssaiNumber: '12345678901234',
      });
      expect(unknown.status).toBe(400);
      expect(await t.prisma.restaurant.count()).toBe(0);
    });
  });

  describe('access', () => {
    it('is closed to visitors, customers, and owners using another app', async () => {
      await t.client('partner').send('get', '/restaurant/profile').expect(401);
      const customer = t.client('partner');
      await customer.register('asha@example.com');
      await customer.send('get', '/restaurant/profile').expect(403);
      await customer.send('post', '/restaurant/branches', BRANCH).expect(403);
      await owner(t);
      const elsewhere = t.client('customer');
      await elsewhere.login('owner@example.com');
      await elsewhere.send('get', '/restaurant/profile').expect(403);
    });

    it('hides one owner’s data from another', async () => {
      const mine = await owner(t);
      const { branch, category, item } = await completeSetup(mine);
      const other = await owner(t, 'Rival', 'rival@example.com');
      const { body: own } = await other
        .send('post', '/restaurant/menu-categories', { name: 'Own' })
        .expect(201);
      const { body: ownBranch } = await other
        .send('post', '/restaurant/branches', BRANCH)
        .expect(201);

      const attempts = [
        ['patch', `/restaurant/branches/${branch.id}`, { name: 'Taken' }],
        ['delete', `/restaurant/branches/${branch.id}`],
        ['put', `/restaurant/branches/${branch.id}/hours`, { hours: [] }],
        ['put', `/restaurant/branches/${branch.id}/holidays`, { holidays: [] }],
        [
          'put',
          `/restaurant/branches/${branch.id}/menu-items/${item.id}/availability`,
          { isAvailable: false },
        ],
        [
          'put',
          `/restaurant/branches/${ownBranch.id}/menu-items/${item.id}/availability`,
          { isAvailable: false },
        ],
        ['patch', `/restaurant/menu-categories/${category.id}`, { name: 'Taken' }],
        ['delete', `/restaurant/menu-categories/${category.id}`],
        ['patch', `/restaurant/menu-items/${item.id}`, { pricePaise: 100 }],
        ['delete', `/restaurant/menu-items/${item.id}`],
        ['delete', `/restaurant/menu-items/${item.id}/image`],
        [
          'post',
          '/restaurant/menu-items',
          { categoryId: category.id, name: 'Planted', foodType: 'veg', pricePaise: 100 },
        ],
      ] as const;
      const statuses = [];
      for (const [method, path, body] of attempts) {
        statuses.push((await other.send(method, path, body)).status);
      }
      expect(statuses).toEqual(attempts.map(() => 404));

      expect((await other.send('get', '/restaurant/menu')).body).toEqual([{ ...own, items: [] }]);
      const menu = await mine.send('get', '/restaurant/menu').expect(200);
      expect(menu.body).toMatchObject([{ name: 'Dosa', items: [{ pricePaise: 12000 }] }]);
    });
  });

  describe('branches', () => {
    it('adds, changes and closes branches', async () => {
      const partner = await owner(t);
      const { body: branch } = await partner
        .send('post', '/restaurant/branches', BRANCH)
        .expect(201);
      expect(branch).toMatchObject({ phone: '+919876543210', isAcceptingOrders: true, hours: [] });
      const { body: changed } = await partner
        .send('patch', `/restaurant/branches/${branch.id}`, {
          isAcceptingOrders: false,
          deliveryRadiusMeters: 3000,
        })
        .expect(200);
      expect(changed).toEqual({ ...branch, isAcceptingOrders: false, deliveryRadiusMeters: 3000 });

      await partner.send('delete', `/restaurant/branches/${branch.id}`).expect(204);
      expect((await partner.send('get', '/restaurant/branches')).body).toEqual([]);
      await partner.send('patch', `/restaurant/branches/${branch.id}`, {}).expect(404);
    });

    it('refuses places outside India and radiuses out of range', async () => {
      const partner = await owner(t);
      const swapped = { ...BRANCH, latitude: 77.6, longitude: 12.9, deliveryRadiusMeters: 90_000 };
      const response = await partner.send('post', '/restaurant/branches', swapped).expect(400);
      expect(response.body.error.details).toHaveLength(3);
    });

    it('replaces hours and holidays, and refuses overlapping hours', async () => {
      const partner = await owner(t);
      const { body: branch } = await partner.send('post', '/restaurant/branches', BRANCH);
      const path = `/restaurant/branches/${branch.id}`;
      const hours = [
        { day: 1, opensAt: 660, closesAt: 900 },
        { day: 1, opensAt: 1080, closesAt: 60 },
      ];
      await partner.send('put', `${path}/hours`, { hours: [hours[0]] }).expect(200);
      expect((await partner.send('put', `${path}/hours`, { hours })).body.hours).toEqual(hours);
      const overlap = [...hours, { day: 2, opensAt: 30, closesAt: 600 }];
      await partner.send('put', `${path}/hours`, { hours: overlap }).expect(400);

      const holidays = ['2027-01-26', '2026-12-25', '2026-12-25'];
      const saved = await partner.send('put', `${path}/holidays`, { holidays }).expect(200);
      expect(saved.body).toMatchObject({ hours, holidays: ['2026-12-25', '2027-01-26'] });
    });
  });

  describe('menu', () => {
    it('creates, changes and removes an item with its options', async () => {
      const partner = await owner(t);
      const { category } = await completeSetup(partner);
      const { body: item } = await partner
        .send('post', '/restaurant/menu-items', {
          categoryId: category.id,
          name: 'Idli',
          description: 'Steamed',
          foodType: 'veg',
          pricePaise: 6000,
          variants: [
            { name: 'Two', priceDeltaPaise: 0 },
            { name: 'Four', priceDeltaPaise: 5000 },
          ],
          addons: [{ name: 'Ghee', pricePaise: 2000 }],
        })
        .expect(201);
      const [two, four] = item.variants;

      const { body: changed } = await partner
        .send('patch', `/restaurant/menu-items/${item.id}`, {
          pricePaise: 6500,
          variants: [
            { id: four.id, name: 'Four', priceDeltaPaise: 5500 },
            { name: 'Six', priceDeltaPaise: 9000 },
          ],
        })
        .expect(200);
      // Fields that were not sent keep their values.
      expect(changed).toMatchObject({
        description: 'Steamed',
        pricePaise: 6500,
        addons: item.addons,
        variants: [{ id: four.id, priceDeltaPaise: 5500 }, { name: 'Six' }],
      });
      await partner
        .send('patch', `/restaurant/menu-items/${item.id}`, {
          name: 'Not saved',
          variants: [{ id: two.id, name: 'Gone', priceDeltaPaise: 0 }],
        })
        .expect(409);

      const menu = await partner.send('get', '/restaurant/menu').expect(200);
      expect(menu.body[0].items[1]).toEqual(changed);
      await partner.send('delete', `/restaurant/menu-items/${item.id}`).expect(204);
      expect((await partner.send('get', '/restaurant/menu')).body[0].items).toHaveLength(1);
    });

    it('renames categories, and removes only empty ones', async () => {
      const partner = await owner(t);
      const { category, item } = await completeSetup(partner);
      const path = `/restaurant/menu-categories/${category.id}`;
      const renamed = await partner.send('patch', path, { name: 'Dosas' }).expect(200);
      expect(renamed.body.name).toBe('Dosas');
      expect((await partner.send('delete', path).expect(409)).body.error.code).toBe(
        'CATEGORY_NOT_EMPTY',
      );
      await partner.send('delete', `/restaurant/menu-items/${item.id}`).expect(204);
      await partner.send('delete', path).expect(204);
      expect((await partner.send('get', '/restaurant/menu')).body).toEqual([]);
    });

    it.each([
      ['a free item', { pricePaise: 0 }],
      ['part of a paisa', { pricePaise: 99.5 }],
      ['an unmarked item', { foodType: undefined }],
      ['a negative add-on', { addons: [{ name: 'Ghee', pricePaise: -1 }] }],
    ])('refuses %s', async (_, change) => {
      const partner = await owner(t);
      const { body: category } = await partner.send('post', '/restaurant/menu-categories', {
        name: 'Dosa',
      });
      const item = { categoryId: category.id, name: 'Dosa', foodType: 'veg', pricePaise: 100 };
      await partner.send('post', '/restaurant/menu-items', { ...item, ...change }).expect(400);
    });
  });

  describe('files', () => {
    it('stores a clean copy of a picture and serves it to everyone', async () => {
      const partner = await owner(t);
      const photo = await picture(2000, 1000)
        .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '12/1 58/1 0/1' } })
        .jpeg()
        .toBuffer();
      const uploadId = await upload(partner, 'image', 'image/jpeg', photo);
      const { body } = await partner
        .send('put', '/restaurant/profile/cover', { uploadId })
        .expect(200);

      const image = await t.client().send('get', `/images/${body.coverImageId}`).expect(200);
      expect(image.headers).toMatchObject({
        'content-type': 'image/webp',
        'cache-control': expect.stringContaining('immutable'),
        'cross-origin-resource-policy': 'cross-origin',
      });
      const { default: sharp } = await import('sharp');
      const metadata = await sharp(image.body).metadata();
      expect([metadata.width, metadata.height, metadata.exif]).toEqual([1600, 800, undefined]);

      // Used once, and gone when removed.
      const again = await partner.send('put', '/restaurant/profile/cover', { uploadId });
      expect(again.body.error.code).toBe('UPLOAD_NOT_FOUND');
      await partner.send('delete', '/restaurant/profile/cover').expect(200);
      await t.client().send('get', `/images/${body.coverImageId}`).expect(404);
    });

    it('refuses files that are not what they claim to be', async () => {
      const partner = await owner(t);
      const html = Buffer.from('<script>alert(1)</script>');
      const image = await upload(partner, 'image', 'image/png', html);
      await partner.send('put', '/restaurant/profile/cover', { uploadId: image }).expect(400);
      const uploadId = await upload(partner, 'document', 'application/pdf', html);
      const response = await partner
        .send('put', '/restaurant/documents/pan_card', { uploadId, fileName: 'pan.pdf' })
        .expect(400);
      expect(response.body.error.code).toBe('INVALID_FILE');
    });

    it('refuses other types and sizes before and during the upload', async () => {
      const partner = await owner(t);
      const ask = (contentType: string, sizeBytes: number) =>
        partner.send('post', '/uploads', { kind: 'image', contentType, sizeBytes });
      await ask('image/svg+xml', 100).expect(400);
      await ask('image/png', 9 * 1024 * 1024).expect(400);
      const { body } = await ask('image/png', 10).expect(201);
      const put = (size: number, type: string) =>
        fetch(body.url, {
          method: 'PUT',
          body: 'x'.repeat(size),
          headers: { 'content-type': type },
        }).then((r) => r.status);
      expect([await put(11, 'image/png'), await put(10, 'text/html')]).toEqual([403, 403]);
    });

    it('does not let anyone use another person’s upload, or a document as a picture', async () => {
      const mine = await owner(t);
      const other = await owner(t, 'Rival', 'rival@example.com');
      const uploadId = await upload(mine, 'document', 'application/pdf', PDF);
      const body = { uploadId, fileName: 'pan.pdf' };
      await other.send('put', '/restaurant/documents/pan_card', body).expect(400);
      await mine.send('put', '/restaurant/profile/cover', { uploadId }).expect(400);
      await mine.send('put', '/restaurant/documents/pan_card', body).expect(200);
    });

    it('attaches a picture to a food item', async () => {
      const partner = await owner(t);
      const { item } = await completeSetup(partner);
      const png = await picture().png().toBuffer();
      const uploadId = await upload(partner, 'image', 'image/png', png);
      const path = `/restaurant/menu-items/${item.id}/image`;
      const { body } = await partner.send('put', path, { uploadId }).expect(200);
      expect(body.imageId).toEqual(expect.any(String));
      expect((await partner.send('delete', path).expect(200)).body.imageId).toBeNull();
    });
  });

  describe('approval', () => {
    it('refuses to send an unfinished restaurant', async () => {
      const partner = await owner(t);
      const response = await partner.send('post', '/restaurant/submit').expect(409);
      expect(response.body.error).toMatchObject({
        code: 'SETUP_INCOMPLETE',
        details: ['branch', 'hours', 'documents', 'menu'],
      });
    });

    it('stays private until approved, and becomes private again when suspended', async () => {
      const partner = await owner(t);
      await completeSetup(partner);
      const visitor = t.client();
      const visible = async () => {
        const list = await visitor.send('get', '/restaurants').expect(200);
        const one = await visitor.send('get', '/restaurants/annapurna');
        const byId = await visitor.send('get', `/restaurants/${partner.restaurant.id}`);
        const menu = await visitor.send('get', '/restaurants/annapurna/menu');
        return [list.body.total, one.status, byId.status, menu.status];
      };
      const hidden = [0, 404, 404, 404];
      expect(await visible()).toEqual(hidden);
      await partner.send('post', '/restaurant/submit').expect(200);
      await partner.send('post', '/restaurant/submit').expect(409);
      expect(await visible()).toEqual(hidden);

      const admin = await t.staff('admin');
      const { id } = partner.restaurant;
      const early = await admin.send('post', `/admin/restaurants/${id}/approve`).expect(409);
      expect(early.body.error.code).toBe('DOCUMENTS_NOT_VERIFIED');
      await approve(admin, id);
      expect(await visible()).toEqual([1, 200, 200, 200]);

      const reason = 'Licence expired';
      await admin.send('post', `/admin/restaurants/${id}/suspend`, { reason }).expect(200);
      expect(await visible()).toEqual(hidden);
      expect((await partner.send('get', '/restaurant/profile')).body).toMatchObject({
        status: 'suspended',
        statusReason: reason,
      });
      await admin.send('post', `/admin/restaurants/${id}/reinstate`).expect(200);
      expect(await visible()).toEqual([1, 200, 200, 200]);

      const log = await t.prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } });
      expect(log.map((entry) => entry.action)).toEqual([
        'restaurant.registered',
        'restaurant.submitted',
        'restaurant.document_verified',
        'restaurant.document_verified',
        'restaurant.approved',
        'restaurant.suspended',
        'restaurant.reinstated',
      ]);
    });

    it('sends a restaurant back with a reason, and accepts it once fixed', async () => {
      const partner = await owner(t);
      await completeSetup(partner);
      await partner.send('post', '/restaurant/submit').expect(200);
      const admin = await t.staff('admin');
      const path = `/admin/restaurants/${partner.restaurant.id}`;
      const { body: detail } = await admin.send('get', path).expect(200);
      expect(detail).toMatchObject({
        owner: { email: 'owner@example.com' },
        branches: [{ name: 'Indiranagar' }],
        menu: [{ name: 'Dosa' }],
      });
      const pan = detail.documents.find((d: { type: string }) => d.type === 'pan_card');
      await admin
        .send('put', `${path}/documents/${pan.id}/review`, { status: 'rejected' })
        .expect(400);
      await admin
        .send('put', `${path}/documents/${pan.id}/review`, { status: 'rejected', note: 'Blurred' })
        .expect(200);
      await admin.send('post', `${path}/reject`, {}).expect(400);
      await admin.send('post', `${path}/reject`, { reason: 'See the PAN card' }).expect(200);

      const { body } = await partner.send('get', '/restaurant/profile').expect(200);
      expect(body).toMatchObject({
        status: 'rejected',
        statusReason: 'See the PAN card',
        missing: ['documents'],
      });
      expect(await addDocument(partner, 'pan_card')).toMatchObject({ missing: [] });
      await partner.send('post', '/restaurant/submit').expect(200);
      expect(await approve(admin, partner.restaurant.id)).toMatchObject({
        status: 'approved',
        statusReason: null,
      });
    });

    it('locks what was reviewed, and leaves the rest open', async () => {
      const partner = await owner(t);
      await completeSetup(partner);
      const uploadId = await upload(partner, 'document', 'application/pdf', PDF);
      await partner.send('post', '/restaurant/submit').expect(200);
      const change = (body: object) => partner.send('patch', '/restaurant/profile', body);
      await change({ fssaiNumber: '99999999999999' }).expect(409);
      await change({ name: 'Something else' }).expect(409);
      await partner
        .send('put', '/restaurant/documents/pan_card', { uploadId, fileName: 'new.pdf' })
        .expect(409);
      const { body } = await change({ name: 'Annapurna', description: 'Since 1972' }).expect(200);
      expect(body.description).toBe('Since 1972');
    });

    it('does not approve a restaurant that lost its menu while waiting', async () => {
      const partner = await owner(t);
      const { item } = await completeSetup(partner);
      await partner.send('post', '/restaurant/submit').expect(200);
      await partner.send('delete', `/restaurant/menu-items/${item.id}`).expect(204);
      const admin = await t.staff('admin');
      await expect(approve(admin, partner.restaurant.id)).rejects.toThrow('409');
    });

    it('lets only one of two decisions win', async () => {
      const partner = await owner(t);
      await completeSetup(partner);
      await partner.send('post', '/restaurant/submit').expect(200);
      const admin = await t.staff('admin');
      const path = `/admin/restaurants/${partner.restaurant.id}/reject`;
      const statuses = await Promise.all(
        ['One', 'Two'].map((reason) => admin.send('post', path, { reason }).then((r) => r.status)),
      );
      expect(statuses.sort()).toEqual([200, 409]);
    });

    it('is for administrators: owners are refused, and support can only look', async () => {
      const partner = await owner(t);
      const path = `/admin/restaurants/${partner.restaurant.id}`;
      await partner.send('get', '/admin/restaurants').expect(403);
      await partner.send('post', `${path}/approve`).expect(403);

      const support = await t.staff('support_agent');
      await support.send('get', '/admin/restaurants?status=draft&search=annap').expect(200);
      await support.send('get', path).expect(200);
      await support.send('post', `${path}/approve`).expect(403);
      await support.send('post', `${path}/documents/${NOBODY}/open`).expect(403);
    });

    it('opens documents only for administrators, as downloads, and records it', async () => {
      const partner = await owner(t);
      const { documents } = await addDocument(partner, 'pan_card');
      const admin = await t.staff('admin');
      const path = `/admin/restaurants/${partner.restaurant.id}/documents/${documents[0]!.id}`;
      const { body } = await admin.send('post', `${path}/open`).expect(200);
      const file = await fetch(body.url);
      expect(file.headers.get('content-disposition')).toContain('attachment');
      expect(Buffer.from(await file.arrayBuffer())).toEqual(PDF);
      const unsigned = body.url.split('?')[0];
      expect((await fetch(unsigned)).status).toBe(403);
      expect(await t.prisma.auditLog.count({ where: { actorId: admin.id } })).toBe(1);
    });
  });

  describe('what customers see', () => {
    it('marks sold-out items, everywhere or at one branch', async () => {
      const partner = await owner(t);
      const { branch, category, item } = await completeSetup(partner);
      const { body: idli } = await partner
        .send('post', '/restaurant/menu-items', {
          categoryId: category.id,
          name: 'Idli',
          foodType: 'veg',
          pricePaise: 6000,
          addons: [
            { name: 'Ghee', pricePaise: 100 },
            { name: 'Podi', pricePaise: 100, isAvailable: false },
          ],
        })
        .expect(201);
      const { body: second } = await partner.send('post', '/restaurant/branches', BRANCH);
      await partner
        .send('put', `/restaurant/branches/${second.id}/hours`, {
          hours: [{ day: 0, opensAt: 0, closesAt: 1440 }],
        })
        .expect(200);
      await partner.send('post', '/restaurant/submit').expect(200);
      await approve(await t.staff('admin'), partner.restaurant.id);

      const available = async (branchId?: string) => {
        const query = branchId ? `?branchId=${branchId}` : '';
        const { body } = await t.client().send('get', `/restaurants/annapurna/menu${query}`);
        return body[0].items.map((i: { isAvailable: boolean }) => i.isAvailable);
      };
      expect(await available(branch.id)).toEqual([true, true]);

      const path = `/restaurant/branches/${branch.id}/menu-items/${item.id}/availability`;
      await partner.send('put', path, { isAvailable: false }).expect(200);
      await partner.send('put', path, { isAvailable: false }).expect(200);
      expect(await available(branch.id)).toEqual([false, true]);
      expect(await available(second.id)).toEqual([true, true]);
      expect(await available()).toEqual([true, true]);
      await partner.send('put', path, { isAvailable: true }).expect(200);
      expect(await available(branch.id)).toEqual([true, true]);

      await partner
        .send('patch', `/restaurant/menu-items/${idli.id}`, { isAvailable: false })
        .expect(200);
      expect(await available(second.id)).toEqual([true, false]);

      const { body: menu } = await t.client().send('get', '/restaurants/annapurna/menu');
      expect(menu[0].items[1].addons).toMatchObject([{ name: 'Ghee' }]);
      await t.client().send('get', `/restaurants/annapurna/menu?branchId=${NOBODY}`).expect(404);
    });

    it('says whether a branch is open, without private details', async () => {
      const partner = await owner(t);
      const { branch } = await completeSetup(partner);
      await partner.send('post', '/restaurant/submit').expect(200);
      await approve(await t.staff('admin'), partner.restaurant.id);
      const get = async () => (await t.client().send('get', '/restaurants/annapurna')).body;

      const shown = await get();
      expect(shown.branches).toMatchObject([{ isOpen: true }]);
      expect(Object.keys(shown).sort()).toEqual([
        'branchId',
        'branches',
        'coverImageId',
        'cuisines',
        'delivers',
        'description',
        'distanceMeters',
        'fssaiNumber',
        'id',
        'isOpen',
        'isPureVeg',
        'name',
        'rating',
        'slug',
        'typicalPricePaise',
      ]);
      await partner
        .send('patch', `/restaurant/branches/${branch.id}`, { isAcceptingOrders: false })
        .expect(200);
      expect((await get()).branches).toMatchObject([{ isOpen: false }]);
    });
  });

  describe('cuisines', () => {
    it('are managed by administrators, and hidden ones cannot be chosen', async () => {
      const partner = await owner(t);
      await partner.send('get', '/admin/cuisines').expect(403);
      const admin = await t.staff('admin');
      const { body: chaat } = await admin
        .send('post', '/admin/cuisines', { name: 'Chaat' })
        .expect(201);
      const copy = await admin.send('post', '/admin/cuisines', { name: 'chaat' }).expect(409);
      expect(copy.body.error.code).toBe('CUISINE_EXISTS');
      const path = `/admin/cuisines/${chaat.id}`;
      await admin.send('patch', path, { isActive: false, name: 'Street food' }).expect(200);

      const names = (await t.client().send('get', '/cuisines')).body.map(
        (c: { name: string }) => c.name,
      );
      expect(names).toEqual(['South Indian']);
      const choose = (cuisineIds: string[]) =>
        partner.send('patch', '/restaurant/profile', { cuisineIds });
      await choose([chaat.id]).expect(400);

      // A restaurant keeps a cuisine that is hidden later.
      await admin.send('patch', path, { isActive: true }).expect(200);
      await choose([chaat.id, partner.cuisine.id]).expect(200);
      await admin.send('patch', path, { isActive: false }).expect(200);
      await choose([chaat.id]).expect(200);
      await admin.send('patch', `/admin/cuisines/${NOBODY}`, { name: 'X' }).expect(404);
    });
  });
});

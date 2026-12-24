import type { AdminRestaurant, DocumentType, OwnRestaurant } from '@tastora/types';
import sharp from 'sharp';
import type { startApp } from './support';

type TestApp = Awaited<ReturnType<typeof startApp>>;
type Client = Pick<ReturnType<TestApp['client']>, 'send'>;

export const BRANCH = {
  name: 'Indiranagar',
  phone: '9876543210',
  addressLine: '12, 100 Feet Road',
  city: 'Bengaluru',
  state: 'Karnataka',
  pincode: '560038',
  latitude: 12.9719,
  longitude: 77.6412,
  deliveryRadiusMeters: 5000,
};
export const ALWAYS = Array.from({ length: 7 }, (_, day) => ({ day, opensAt: 0, closesAt: 1440 }));
export const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

export const picture = (width = 40, height = 30) =>
  sharp({ create: { width, height, channels: 3, background: '#c05a00' } });

/** Uploads the way a browser does. Returns the id to attach. */
export async function upload(
  client: Client,
  kind: 'image' | 'document',
  contentType: string,
  bytes: Buffer,
): Promise<string> {
  const { body } = await client
    .send('post', '/uploads', { kind, contentType, sizeBytes: bytes.length })
    .expect(201);
  const response = await fetch(body.url, {
    method: 'PUT',
    body: new Uint8Array(bytes),
    headers: { 'content-type': contentType },
  });
  if (!response.ok) throw new Error(`Storage answered ${response.status}`);
  return body.uploadId;
}

export async function addDocument(client: Client, type: DocumentType): Promise<OwnRestaurant> {
  const uploadId = await upload(client, 'document', 'application/pdf', PDF);
  const { body } = await client
    .send('put', `/restaurant/documents/${type}`, { uploadId, fileName: `${type}.pdf` })
    .expect(200);
  return body;
}

/** A signed-in owner with a draft restaurant. */
export async function owner(t: TestApp, name = 'Annapurna', email = 'owner@example.com') {
  const cuisine = await t.prisma.cuisine.upsert({
    where: { slug: 'south-indian' },
    create: { name: 'South Indian', slug: 'south-indian' },
    update: {},
  });
  const client = t.client('partner');
  const { user } = await client.register(email);
  const { body } = await client
    .send('post', '/restaurant/onboarding', {
      name,
      cuisineIds: [cuisine.id],
      fssaiNumber: '12345678901234',
    })
    .expect(201);
  return { ...client, userId: user.id, cuisine, restaurant: body as OwnRestaurant };
}

/** Everything a restaurant needs before it can be submitted. */
export async function completeSetup(client: Client) {
  const { body: branch } = await client.send('post', '/restaurant/branches', BRANCH).expect(201);
  await client
    .send('put', `/restaurant/branches/${branch.id}/hours`, { hours: ALWAYS })
    .expect(200);
  const { body: category } = await client
    .send('post', '/restaurant/menu-categories', { name: 'Dosa' })
    .expect(201);
  const { body: item } = await client
    .send('post', '/restaurant/menu-items', {
      categoryId: category.id,
      name: 'Masala dosa',
      foodType: 'veg',
      pricePaise: 12000,
    })
    .expect(201);
  await addDocument(client, 'fssai_license');
  await addDocument(client, 'pan_card');
  return { branch, category, item };
}

export async function approve(admin: Client, id: string): Promise<AdminRestaurant> {
  const { body } = await admin.send('get', `/admin/restaurants/${id}`).expect(200);
  for (const document of (body as AdminRestaurant).documents) {
    await admin
      .send('put', `/admin/restaurants/${id}/documents/${document.id}/review`, {
        status: 'verified',
      })
      .expect(200);
  }
  return (await admin.send('post', `/admin/restaurants/${id}/approve`).expect(200)).body;
}

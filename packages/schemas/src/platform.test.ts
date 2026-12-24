import { cuisineSchema, platformStatusSchema } from './platform';

describe('response schemas', () => {
  it('accepts a cuisine and drops fields that are not part of the contract', () => {
    const cuisine = {
      id: '0b0f0c4e-5d0a-4a39-9f0e-0d3c5f1f2a11',
      name: 'Biryani',
      slug: 'biryani',
    };
    expect(cuisineSchema.parse({ ...cuisine, isActive: true })).toEqual(cuisine);
  });

  it('rejects a status that is missing a service', () => {
    const result = platformStatusSchema.safeParse({
      status: 'ok',
      services: { database: 'up', cache: 'up' },
      checkedAt: new Date().toISOString(),
    });
    expect(result.success).toBe(false);
  });
});

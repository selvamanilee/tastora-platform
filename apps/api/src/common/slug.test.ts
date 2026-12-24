import { slugify } from './slug';

it.each([
  ['Annapurna Café', 'annapurna-cafe'],
  ['Mom’s Kitchen & Co.', 'moms-kitchen-co'],
  ['अन्नपूर्णा', ''],
])('%s → %s', (name, slug) => expect(slugify(name)).toBe(slug));

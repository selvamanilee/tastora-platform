import { randomBytes } from 'node:crypto';

/** Latin letters and digits joined by hyphens. Empty when the name has none. */
export const slugify = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const withRandomSuffix = (slug: string): string =>
  `${slug}-${randomBytes(3).toString('hex')}`;

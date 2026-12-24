import { z } from 'zod';

// Building blocks for the schemas in this package. Not exported from it.

export const text = (max: number, required: string) =>
  z.string().trim().min(1, required).max(max, `Use ${max} characters or fewer.`);
export const optionalText = (max: number) =>
  z.string().trim().max(max, `Use ${max} characters or fewer.`).default('');

export const nullableText = z.string().nullable();
export const pageFields = {
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
export const searchField = z.string().trim().max(100).default('');

export const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    page: z.number(),
    pageSize: z.number(),
    total: z.number(),
  });

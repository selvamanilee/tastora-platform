import type { ApiErrorBody, Cuisine, PlatformStatus } from '@tastora/types';
import { z } from 'zod';

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(z.string()).optional(),
    requestId: z.string(),
  }),
}) satisfies z.ZodType<ApiErrorBody>;

export const cuisineSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  slug: z.string().min(1),
}) satisfies z.ZodType<Cuisine>;

export const cuisineListSchema = z.array(cuisineSchema);

const serviceStateSchema = z.enum(['up', 'down']);

export const platformStatusSchema = z.object({
  status: z.enum(['ok', 'degraded', 'down']),
  services: z.object({
    database: serviceStateSchema,
    cache: serviceStateSchema,
    worker: serviceStateSchema,
  }),
  checkedAt: z.iso.datetime(),
}) satisfies z.ZodType<PlatformStatus>;

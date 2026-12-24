import { z } from 'zod';

const urlWithProtocol = (...protocols: string[]) =>
  z.string().refine((value) => URL.canParse(value) && protocols.includes(new URL(value).protocol), {
    error: `must be a URL starting with ${protocols.map((p) => `${p}//`).join(' or ')}`,
  });

const originList = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  )
  .refine((origins) => origins.length > 0, { error: 'must list at least one origin' })
  .refine((origins) => origins.every((o) => URL.canParse(o) && new URL(o).origin === o), {
    error:
      'must be comma-separated origins such as https://tastora.in, without a path or trailing slash',
  });

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  REDIS_URL: urlWithProtocol('redis:', 'rediss:'),
});

const apiEnvSchema = serverEnvSchema.extend({
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: urlWithProtocol('postgresql:', 'postgres:'),
  CORS_ORIGINS: originList,
});

export type WorkerEnv = z.infer<typeof serverEnvSchema>;
export type ApiEnv = z.infer<typeof apiEnvSchema>;

type Source = Record<string, string | undefined>;

function parse<T extends z.ZodType>(schema: T, source: Source): z.infer<T> {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  // Names and reasons only: values may be secrets.
  const problems = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid environment configuration:\n${problems.join('\n')}`);
}

export const parseApiEnv = (source: Source): ApiEnv => parse(apiEnvSchema, source);
export const parseWorkerEnv = (source: Source): WorkerEnv => parse(serverEnvSchema, source);

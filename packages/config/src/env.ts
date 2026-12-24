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

/** Marks the example secret in .env.example, which is public and must never protect real accounts. */
const EXAMPLE_SECRET_PREFIX = 'local-only-';

const apiEnvSchema = serverEnvSchema
  .extend({
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    DATABASE_URL: urlWithProtocol('postgresql:', 'postgres:'),
    CORS_ORIGINS: originList,
    AUTH_SECRET: z.string().min(32, 'must be at least 32 characters'),
    /** `console` writes messages to the log and to Redis for tests. */
    SMS_PROVIDER: z.enum(['disabled', 'console']).default('disabled'),
    STORAGE_ENDPOINT: urlWithProtocol('http:', 'https:'),
    /** Where browsers reach the storage, when that differs from where the API does. */
    STORAGE_PUBLIC_ENDPOINT: urlWithProtocol('http:', 'https:').optional(),
    STORAGE_REGION: z.string().min(1).default('ap-south-1'),
    STORAGE_BUCKET: z.string().min(3),
    STORAGE_ACCESS_KEY_ID: z.string().min(1),
    STORAGE_SECRET_ACCESS_KEY: z.string().min(1),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (env.AUTH_SECRET.startsWith(EXAMPLE_SECRET_PREFIX)) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_SECRET'],
        message: 'must not be the example value in production',
      });
    }
    if (env.SMS_PROVIDER === 'console') {
      ctx.addIssue({
        code: 'custom',
        path: ['SMS_PROVIDER'],
        message: 'must not be `console` in production: it would write sign-in codes to the log',
      });
    }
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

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

/** Compose passes a variable that is not set as an empty one. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

/** For a test site without Redis: see `apps/api/src/cache/cache.module.ts`. */
export const IN_MEMORY = 'memory:';

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  REDIS_URL: urlWithProtocol('redis:', 'rediss:'),
  /** Serves measurements for Prometheus. Never open it to the internet. */
  METRICS_PORT: optional(z.coerce.number().int().min(1).max(65535)),
  /** Which build runs. Deployments set it. */
  RELEASE: optional(z.string()),
  /** Unexpected errors go there. Read by `@tastora/observability` before anything else starts. */
  SENTRY_DSN: optional(urlWithProtocol('https:', 'http:')),
  SENTRY_TRACES_SAMPLE_RATE: optional(z.coerce.number().min(0).max(1)),
});

/** Marks the example secret in .env.example, which is public and must never protect real accounts. */
const EXAMPLE_SECRET_PREFIX = 'local-only-';

/** How messages reach people. The API and the worker need the same values. */
const messagingFields = {
  /** `console` writes messages to the log, and to Redis for tests. */
  SMS_PROVIDER: z.enum(['disabled', 'console', 'twilio']).default('disabled'),
  TWILIO_ACCOUNT_SID: optional(z.string().regex(/^AC\w+$/, 'must start with AC')),
  TWILIO_AUTH_TOKEN: optional(z.string().min(1)),
  /** A number, a sender id, or a messaging service that starts with MG. */
  TWILIO_FROM: optional(z.string().min(1)),
  EMAIL_PROVIDER: z.enum(['disabled', 'console', 'smtp']).default('disabled'),
  SMTP_URL: optional(urlWithProtocol('smtp:', 'smtps:')),
  /** Such as `Tastora <orders@tastora.in>`. */
  EMAIL_FROM: optional(z.string().regex(/[^\s@<]+@[^\s@>]+/, 'must contain an email address')),
  /** Push is off until all three are set. `pnpm push:keys` makes the keys. */
  WEB_PUSH_PUBLIC_KEY: optional(z.string().regex(/^[\w-]{87}$/, 'is not a VAPID public key')),
  WEB_PUSH_PRIVATE_KEY: optional(z.string().regex(/^[\w-]{43}$/, 'is not a VAPID private key')),
  /** Where push services can reach you, such as `mailto:tech@tastora.in`. */
  WEB_PUSH_CONTACT: optional(urlWithProtocol('mailto:', 'https:')),
};
type MessagingFields = z.infer<z.ZodObject<typeof messagingFields>> & { NODE_ENV: string };

function checkMessaging(env: MessagingFields, ctx: z.RefinementCtx): void {
  const need = (names: (keyof MessagingFields)[], message: string) => {
    for (const name of names.filter((n) => !env[n])) {
      ctx.addIssue({ code: 'custom', path: [name], message });
    }
  };
  if (env.SMS_PROVIDER === 'twilio') {
    need(
      ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM'],
      'must be set when SMS_PROVIDER is `twilio`',
    );
  }
  if (env.EMAIL_PROVIDER === 'smtp') {
    need(['SMTP_URL', 'EMAIL_FROM'], 'must be set when EMAIL_PROVIDER is `smtp`');
  }
  const push = ['WEB_PUSH_PUBLIC_KEY', 'WEB_PUSH_PRIVATE_KEY', 'WEB_PUSH_CONTACT'] as const;
  if (push.some((name) => env[name])) need([...push], 'must be set with the other two');
  if (env.NODE_ENV !== 'production') return;
  for (const name of ['SMS_PROVIDER', 'EMAIL_PROVIDER'] as const) {
    if (env[name] !== 'console') continue;
    ctx.addIssue({
      code: 'custom',
      path: [name],
      message: 'must not be `console` in production: it would write sign-in codes to the log',
    });
  }
}

const webAppUrl = (port: number) =>
  z
    .string()
    .default(`http://localhost:${port}`)
    .refine((o) => URL.canParse(o) && new URL(o).origin === o, {
      error: 'must be an origin such as https://tastora.in, without a path or trailing slash',
    });

const workerEnvSchema = serverEnvSchema
  .extend({
    DATABASE_URL: urlWithProtocol('postgresql:', 'postgres:'),
    ...messagingFields,
    /** Where links in emails lead. */
    CUSTOMER_APP_URL: webAppUrl(3000),
    PARTNER_APP_URL: webAppUrl(3002),
    DELIVERY_APP_URL: webAppUrl(3003),
  })
  .superRefine((env, ctx) => {
    checkMessaging(env, ctx);
    if (env.NODE_ENV !== 'production' || env.EMAIL_PROVIDER === 'disabled') return;
    for (const name of ['CUSTOMER_APP_URL', 'PARTNER_APP_URL', 'DELIVERY_APP_URL'] as const) {
      if (env[name].startsWith('https://')) continue;
      ctx.addIssue({
        code: 'custom',
        path: [name],
        message: 'must be an https address in production, because emails link to it',
      });
    }
  });

const apiEnvSchema = serverEnvSchema
  .extend({
    REDIS_URL: z.literal(IN_MEMORY).or(urlWithProtocol('redis:', 'rediss:')),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    DATABASE_URL: urlWithProtocol('postgresql:', 'postgres:'),
    ...messagingFields,
    CORS_ORIGINS: originList,
    AUTH_SECRET: z.string().min(32, 'must be at least 32 characters'),
    /** Online payment is off until all three are set. */
    RAZORPAY_KEY_ID: optional(
      z.string().regex(/^rzp_(test|live)_\w+$/, 'must start rzp_test_ or rzp_live_'),
    ),
    RAZORPAY_KEY_SECRET: optional(z.string().min(1)),
    RAZORPAY_WEBHOOK_SECRET: optional(z.string().min(16, 'must be at least 16 characters')),
    /** Points at the fake Razorpay for development and tests. */
    RAZORPAY_FAKE_URL: optional(urlWithProtocol('http:')),
    STORAGE_ENDPOINT: urlWithProtocol('http:', 'https:'),
    /** Where browsers reach the storage, when that differs from where the API does. */
    STORAGE_PUBLIC_ENDPOINT: urlWithProtocol('http:', 'https:').optional(),
    STORAGE_REGION: z.string().min(1).default('ap-south-1'),
    STORAGE_BUCKET: z.string().min(3),
    STORAGE_ACCESS_KEY_ID: z.string().min(1),
    STORAGE_SECRET_ACCESS_KEY: z.string().min(1),
  })
  .superRefine((env, ctx) => {
    const razorpay = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'] as const;
    if (razorpay.some((name) => env[name])) {
      for (const name of razorpay.filter((n) => !env[n])) {
        ctx.addIssue({ code: 'custom', path: [name], message: 'must be set with the other two' });
      }
    }
    if (env.RAZORPAY_FAKE_URL && env.RAZORPAY_KEY_ID?.startsWith('rzp_live_')) {
      ctx.addIssue({
        code: 'custom',
        path: ['RAZORPAY_FAKE_URL'],
        message: 'must not be set with live keys',
      });
    }
    checkMessaging(env, ctx);
    if (env.NODE_ENV !== 'production') return;
    if (env.AUTH_SECRET.startsWith(EXAMPLE_SECRET_PREFIX)) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_SECRET'],
        message: 'must not be the example value in production',
      });
    }
    if (env.RAZORPAY_FAKE_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['RAZORPAY_FAKE_URL'],
        message: 'must not be set in production: anyone could pretend to pay',
      });
    }
  });

export type WorkerEnv = z.infer<typeof workerEnvSchema>;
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
export const parseWorkerEnv = (source: Source): WorkerEnv => parse(workerEnvSchema, source);
export type MessagingEnv = Pick<ApiEnv, keyof typeof messagingFields>;

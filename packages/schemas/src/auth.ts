import {
  APPS,
  type AuthResult,
  type CurrentUser,
  type OtpSent,
  type Page,
  PERMISSIONS,
  ROLES,
  USER_STATUSES,
  type SessionInfo,
  type UserSummary,
} from '@tastora/types';
import { z } from 'zod';
import { pageFields, pageOf, searchField } from './fields';

// --- Fields ---

export const nameSchema = z
  .string()
  .trim()
  .min(1, 'Enter your name.')
  .max(80, 'Use 80 characters or fewer.');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'That email address is too long.')
  .pipe(z.email('Enter an email address like name@example.com.'));

/** Accepts the ways people write Indian mobile numbers and returns E.164. */
export const phoneSchema = z
  .string()
  .transform((value) => value.replace(/[\s()-]/g, '').replace(/^(?:\+?91|0)?(?=\d{10}$)/, '+91'))
  .pipe(z.string().regex(/^\+91[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number.'));

export const newPasswordSchema = z
  .string()
  .min(10, 'Use at least 10 characters.')
  .max(128, 'Use 128 characters or fewer.');

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code.');

// --- Requests. Strict, so an unexpected property such as `roles` is an error, not ignored. ---

export const registerSchema = z.strictObject({
  name: nameSchema,
  email: emailSchema,
  password: newPasswordSchema,
});

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.').max(128, 'Use 128 characters or fewer.'),
});

export const sendOtpSchema = z.strictObject({ phone: phoneSchema });
export const verifyOtpSchema = z.strictObject({ phone: phoneSchema, code: otpCodeSchema });
/** Without an address of your own yet, this one becomes yours. */
export const sendEmailCodeSchema = z.strictObject({ email: emailSchema });
export const confirmEmailSchema = z.strictObject({ email: emailSchema, code: otpCodeSchema });
export const updateProfileSchema = z.strictObject({ name: nameSchema });

export const userListQuerySchema = z.strictObject({
  search: searchField,
  role: z.enum(ROLES).optional(),
  status: z.enum(USER_STATUSES).optional(),
  ...pageFields,
});

export const setRolesSchema = z.strictObject({
  roles: z
    .array(z.enum(ROLES))
    .max(ROLES.length)
    .refine((roles) => new Set(roles).size === roles.length, 'List each role once.'),
});

export type RegisterInput = z.output<typeof registerSchema>;
export type LoginInput = z.output<typeof loginSchema>;
export type SendOtpInput = z.output<typeof sendOtpSchema>;
export type VerifyOtpInput = z.output<typeof verifyOtpSchema>;
export type SendEmailCodeInput = z.output<typeof sendEmailCodeSchema>;
export type ConfirmEmailInput = z.output<typeof confirmEmailSchema>;
export type UpdateProfileInput = z.output<typeof updateProfileSchema>;
export type UserListQuery = z.output<typeof userListQuerySchema>;
export type SetRolesInput = z.output<typeof setRolesSchema>;

// --- Responses ---

export const currentUserSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  roles: z.array(z.enum(ROLES)),
  permissions: z.array(z.enum(PERMISSIONS)),
}) satisfies z.ZodType<CurrentUser>;

export const authResultSchema = z.object({
  accessToken: z.string(),
  user: currentUserSchema,
}) satisfies z.ZodType<AuthResult>;

export const otpSentSchema = z.object({
  expiresInSeconds: z.number(),
  resendAfterSeconds: z.number(),
}) satisfies z.ZodType<OtpSent>;

export const sessionListSchema = z.array(
  z.object({
    id: z.uuid(),
    app: z.enum(APPS),
    userAgent: z.string().nullable(),
    createdAt: z.iso.datetime(),
    lastUsedAt: z.iso.datetime(),
    isCurrent: z.boolean(),
  }),
) satisfies z.ZodType<SessionInfo[]>;

export const userSummarySchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  status: z.enum(USER_STATUSES),
  roles: z.array(z.enum(ROLES)),
  createdAt: z.iso.datetime(),
}) satisfies z.ZodType<UserSummary>;

export const userPageSchema = pageOf(userSummarySchema) satisfies z.ZodType<Page<UserSummary>>;

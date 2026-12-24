import { createHmac, timingSafeEqual } from 'node:crypto';

/** Razorpay signs with HMAC-SHA256, written as hex. */
export const sign = (secret: string, message: string | Buffer): string =>
  createHmac('sha256', secret).update(message).digest('hex');

export function isSigned(
  secret: string,
  message: string | Buffer,
  signature: string | undefined,
): boolean {
  if (!secret || !signature) return false;
  const expected = Buffer.from(sign(secret, message));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

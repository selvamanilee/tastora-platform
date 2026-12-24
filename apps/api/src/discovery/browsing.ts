import { Throttle } from '@nestjs/throttler';

/**
 * For reads that every visitor makes many times a minute. The allowance is larger than usual because
 * Indian mobile networks put many people behind one address.
 */
export const Browsing = () => Throttle({ default: { ttl: 60_000, limit: 600 } });

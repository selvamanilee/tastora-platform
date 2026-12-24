import { Throttle } from '@nestjs/throttler';

/**
 * For what an app does many times a minute: browsing, and following orders as they change. The
 * allowance is larger than usual because Indian mobile networks put many people behind one address.
 */
export const Frequent = () => Throttle({ default: { ttl: 60_000, limit: 600 } });

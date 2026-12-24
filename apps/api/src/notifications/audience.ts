import type { Principal } from '../auth/access.decorators';
import type { NotificationAudience } from '../generated/prisma/client';

/** A session's permissions depend on its app, so news for an owner's own orders stays apart. */
export const audienceOf = ({ user }: Principal): NotificationAudience =>
  user.permissions.includes('restaurant:manage')
    ? 'partner'
    : user.permissions.includes('delivery:work')
      ? 'delivery'
      : 'customer';

/** How long a customer has to pay for an order. */
export const TIME_TO_PAY_MS = 30 * 60_000;
/** Allows for a payment that was under way when the time ran out. */
export const LAPSE_AFTER_MS = TIME_TO_PAY_MS + 5 * 60_000;

export const payBy = (createdAt: Date): Date => new Date(createdAt.getTime() + TIME_TO_PAY_MS);

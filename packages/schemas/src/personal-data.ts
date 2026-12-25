const EMAIL = /[^\s@<>"'(),:;=&/]+@[^\s@<>"'(),:;=&/]+\.[a-z]{2,}/gi;
const PHONE = /(?<![\w.-])(?:\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}(?![\w-])/g;
const POSITION = /\b(latitude|longitude)(["']?\s*[=:]\s*)-?[\d.]+/gi;
const PRIVATE_FIELDS = new Set(['latitude', 'longitude', 'email', 'phone', 'password', 'code']);
const DEEPEST = 12;

/** Takes addresses, phone numbers and positions out of text that leaves Tastora. */
export const hidePersonalText = (text: string): string =>
  text.replace(EMAIL, '[email]').replace(PHONE, '[phone]').replace(POSITION, '$1$2[hidden]');

/** The same for every text inside a report. What is nested too deeply is left out. */
export function hidePersonalData<T>(value: T, depth = 0): T {
  if (typeof value === 'string') return hidePersonalText(value) as T;
  if (typeof value !== 'object' || value === null) return value;
  if (depth === DEEPEST) return undefined as T;
  if (Array.isArray(value)) return value.map((item) => hidePersonalData(item, depth + 1)) as T;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      PRIVATE_FIELDS.has(key.toLowerCase()) && item !== null
        ? '[hidden]'
        : hidePersonalData(item as unknown, depth + 1),
    ]),
  ) as T;
}

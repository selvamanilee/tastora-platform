/** Reads an amount typed in rupees, such as “1,250” or “99.50”. Undefined when it is not one. */
export function parseRupees(text: string): number | undefined {
  const match = /^₹?\s*([\d,]+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  const digits = match?.[1]?.replaceAll(',', '');
  if (!digits) return undefined;
  return Number(digits) * 100 + Number((match?.[2] ?? '').padEnd(2, '0'));
}

const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** ₹1,250, ₹99.50 or −₹20. */
export function formatPaise(paise: number): string {
  const amount = Math.abs(paise);
  const rupees = whole.format(Math.floor(amount / 100));
  const rest = amount % 100;
  return `${paise < 0 ? '−' : ''}₹${rupees}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

/** The same amount as someone would type it: no symbol, no separators. */
export const toRupeeText = (paise: number): string => formatPaise(paise).replace(/[₹,]/g, '');

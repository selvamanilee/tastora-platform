const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** An order number, however it was copied. */
const NUMBER = /^\d{4} ?\d{4}$/;

export const containing = (search: string) => ({
  contains: search,
  mode: 'insensitive' as const,
});

export const matchingPerson = (search: string) => ({
  OR: [{ name: containing(search) }, { email: containing(search) }, { phone: containing(search) }],
});

export const isUuid = (text: string): boolean => UUID.test(text);

export const asOrderNumber = (text: string): number | null =>
  NUMBER.test(text) ? Number(text.replace(' ', '')) : null;

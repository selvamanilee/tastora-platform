/** `?a=1&b=2`, without the values that are undefined or empty. */
export function toQuery(values: Record<string, string | number | boolean | undefined>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') params.set(name, `${value}`);
  }
  return params.size ? `?${params}` : '';
}

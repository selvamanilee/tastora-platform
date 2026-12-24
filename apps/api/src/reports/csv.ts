type Cell = string | number | Date | null;

/** A column: its heading, and what it shows of a row. */
export type Column<T> = [heading: string, value: (row: T) => Cell];

const indiaTime = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Asia/Kolkata',
});

export function toCell(value: Cell): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  if (value instanceof Date) return indiaTime.format(value);
  // A spreadsheet runs text that begins like this as a formula, and customers choose their names.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** The mark at the start makes Excel read it as UTF-8. */
export function toCsv<T>(columns: Column<T>[], rows: T[]): string {
  const lines = [
    columns.map(([heading]) => toCell(heading)),
    ...rows.map((row) => columns.map(([, value]) => toCell(value(row)))),
  ];
  return `\uFEFF${lines.map((cells) => cells.join(',')).join('\r\n')}\r\n`;
}

import { toCell, toCsv } from './csv';

describe('toCsv', () => {
  it('writes a heading and a line for each row', () => {
    const csv = toCsv<{ name: string; amount: number }>(
      [
        ['Name', (row) => row.name],
        ['Amount', (row) => row.amount],
      ],
      [{ name: 'Asha', amount: 12.5 }],
    );
    expect(csv).toBe('\uFEFFName,Amount\r\nAsha,12.5\r\n');
  });

  it('quotes text that would break the lines', () => {
    expect(toCell('Rao, "Asha"\nB')).toBe('"Rao, ""Asha""\nB"');
  });

  it.each(['=1+1', '+91', '-2', '@SUM(A1)', '\tx'])('does not let %j run as a formula', (text) => {
    expect(toCell(text).startsWith("'")).toBe(true);
  });

  it('keeps amounts below zero as numbers, and leaves out what is missing', () => {
    expect(toCell(-20)).toBe('-20');
    expect(toCell(null)).toBe('');
  });

  it('writes times in India', () => {
    expect(toCell(new Date('2026-12-24T20:00:00Z'))).toBe('2026-12-25 01:30:00');
  });
});

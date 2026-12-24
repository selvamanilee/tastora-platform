import { formatPaise, parseRupees, toRupeeText } from './money';

it.each([
  ['120', 12000],
  ['99.5', 9950],
  ['₹1,250.05', 125005],
  ['0', 0],
  ['', undefined],
  [',', undefined],
  ['12.345', undefined],
  ['-5', undefined],
  ['1e3', undefined],
])('reads “%s”', (text, paise) => expect(parseRupees(text)).toBe(paise));

it.each([
  [12000, '₹120', '120'],
  [9950, '₹99.50', '99.50'],
  [12500005, '₹1,25,000.05', '125000.05'],
])('writes %d paise', (paise, shown, typed) => {
  expect(formatPaise(paise)).toBe(shown);
  expect(toRupeeText(paise)).toBe(typed);
});

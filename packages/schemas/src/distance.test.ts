import { formatMeters, metersBetween } from './distance';

describe('metersBetween', () => {
  it('measures a degree of latitude as about 111 km', () => {
    const at = (latitude: number) => ({ latitude, longitude: 77 });
    expect(metersBetween(at(12), at(13))).toBeCloseTo(111_195, -2);
    expect(metersBetween(at(12), at(12))).toBe(0);
  });
});

describe('formatMeters', () => {
  it.each([
    [0, '10 m'],
    [944, '940 m'],
    [960, '1 km'],
    [1234, '1.2 km'],
  ])('writes %d as %s', (meters, text) => {
    expect(formatMeters(meters)).toBe(text);
  });
});

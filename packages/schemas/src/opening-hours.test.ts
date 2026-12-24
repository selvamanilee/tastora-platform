import { hoursOverlap, isOpenAt, nextOpening } from './opening-hours';

const at = (india: string) => new Date(`${india}:00+05:30`);
const LUNCH = { day: 4, opensAt: 720, closesAt: 900 };
// Friday, 6 pm to 1 am.
const LATE = { day: 5, opensAt: 1080, closesAt: 60 };

describe('hoursOverlap', () => {
  it.each([
    ['nothing', [], false],
    ['separate meals', [LUNCH, { day: 4, opensAt: 1080, closesAt: 1380 }], false],
    ['one meal ending as the next begins', [LUNCH, { day: 4, opensAt: 900, closesAt: 960 }], false],
    ['overlapping meals', [LUNCH, { day: 4, opensAt: 890, closesAt: 960 }], true],
    [
      'a late night running into the next morning',
      [LATE, { day: 6, opensAt: 30, closesAt: 600 }],
      true,
    ],
    [
      'Saturday night running into Sunday',
      [
        { day: 6, opensAt: 1200, closesAt: 120 },
        { day: 0, opensAt: 60, closesAt: 600 },
      ],
      true,
    ],
    [
      'every day around the clock',
      Array.from({ length: 7 }, (_, day) => ({ day, opensAt: 0, closesAt: 1440 })),
      false,
    ],
  ])('%s', (_, hours, expected) => expect(hoursOverlap(hours)).toBe(expected));
});

describe('isOpenAt', () => {
  // 24 December 2026 is a Thursday.
  it('uses India time and excludes the closing minute', () => {
    expect(isOpenAt([LUNCH], [], new Date('2026-12-24T06:30:00Z'))).toBe(true);
    expect(isOpenAt([LUNCH], [], at('2026-12-24T11:59'))).toBe(false);
    expect(isOpenAt([LUNCH], [], at('2026-12-24T15:00'))).toBe(false);
  });

  it('stays open past midnight', () => {
    expect(isOpenAt([LATE], [], at('2026-12-25T23:59'))).toBe(true);
    expect(isOpenAt([LATE], [], at('2026-12-26T00:59'))).toBe(true);
    expect(isOpenAt([LATE], [], at('2026-12-26T01:00'))).toBe(false);
  });

  it('applies a holiday to the night that starts on it, not the one before', () => {
    expect(isOpenAt([LATE], ['2026-12-25'], at('2026-12-26T00:30'))).toBe(false);
    expect(isOpenAt([LATE], ['2026-12-26'], at('2026-12-26T00:30'))).toBe(true);
  });
});

describe('nextOpening', () => {
  // 1 March 2027 is a Monday. 06:30 UTC is noon in India.
  const noon = new Date('2027-03-01T06:30:00Z');
  const lunch = { day: 1, opensAt: 11 * 60, closesAt: 15 * 60 };
  const dinner = { day: 1, opensAt: 18 * 60, closesAt: 23 * 60 };
  const wednesday = { day: 3, opensAt: 9 * 60, closesAt: 17 * 60 };

  it('finds the next start today, or on a later day', () => {
    expect(nextOpening([lunch, dinner], [], noon)).toEqual({ inDays: 0, day: 1, opensAt: 1080 });
    expect(nextOpening([lunch, wednesday], [], noon)).toEqual({ inDays: 2, day: 3, opensAt: 540 });
    expect(nextOpening([lunch], [], noon)).toEqual({ inDays: 7, day: 1, opensAt: 660 });
  });

  it('skips holidays, and gives up after a week', () => {
    expect(nextOpening([dinner, wednesday], ['2027-03-01'], noon)?.inDays).toBe(2);
    expect(nextOpening([wednesday], ['2027-03-03'], noon)).toBeNull();
    expect(nextOpening([], [], noon)).toBeNull();
  });
});

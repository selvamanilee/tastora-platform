import { hidePersonalData, hidePersonalText } from './personal-data';

describe('hidePersonalText', () => {
  it.each([
    ['No user asha@example.com here', 'No user [email] here'],
    ['Text to +919876543210 failed', 'Text to [phone] failed'],
    ['call 98765 43210.', 'call [phone].'],
    [
      '/restaurants?latitude=12.97&longitude=-77.6&page=2',
      '/restaurants?latitude=[hidden]&longitude=[hidden]&page=2',
    ],
    ['{"latitude":12.97}', '{"latitude":[hidden]}'],
  ])('%s', (text, expected) => expect(hidePersonalText(text)).toBe(expected));

  it('keeps what helps to find a mistake', () => {
    const text = 'Order 1234 5678, id 9b2f9876543210-aa, at 1766650000.123, total 9876';
    expect(hidePersonalText(text)).toBe(text);
  });
});

describe('hidePersonalData', () => {
  it('goes through everything', () => {
    const report = {
      values: [{ value: 'asha@example.com', line: 3 }],
      extra: { phone: '+919876543210', email: null, isOpen: true },
    };
    expect(hidePersonalData(report)).toEqual({
      values: [{ value: '[email]', line: 3 }],
      extra: { phone: '[hidden]', email: null, isOpen: true },
    });
  });

  it('survives something that contains itself', () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(() => hidePersonalData(loop)).not.toThrow();
  });
});

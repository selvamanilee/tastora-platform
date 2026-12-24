import { fillWording, pushDeviceSchema, unknownField } from './messages';

describe('wording', () => {
  it('fills in what stands in braces', () => {
    expect(fillWording('{restaurant} says {restaurant}', { restaurant: 'Annapoorna' })).toBe(
      'Annapoorna says Annapoorna',
    );
  });

  it('leaves out what has no value, and never reads values as wording', () => {
    expect(fillWording('A{pay}B', {})).toBe('AB');
    expect(fillWording('{restaurant}', { restaurant: '{pay}', pay: '₹35' })).toBe('{pay}');
    expect(fillWording('{restaurant}', { restaurant: '$& $1' })).toBe('$& $1');
  });

  it.each([
    ['Order from {restaurant}', undefined],
    ['No braces', undefined],
    ['Order {order}', 'order'],
    ['Broken {restaurant', '{'],
    ['Empty {}', ''],
  ])('checks %p', (wording, expected) => {
    expect(unknownField('order_accepted', wording)).toBe(expected);
  });
});

describe('push devices', () => {
  const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };
  const isValid = (endpoint: string) => pushDeviceSchema.safeParse({ endpoint, keys }).success;

  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-sg2p.notify.windows.com/w/?token=abc',
    'https://web.push.apple.com/abc',
  ])('accepts %s', (endpoint) => expect(isValid(endpoint)).toBe(true));

  // Tastora's server would send requests there.
  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com:8443/fcm/send/abc',
    'https://fcm.googleapis.com.example.com/abc',
    'https://example.com/?fcm.googleapis.com',
    'https://localhost/abc',
    'https://169.254.169.254/abc',
    'https://user@fcm.googleapis.com/abc',
    'not an address',
  ])('refuses %s', (endpoint) => expect(isValid(endpoint)).toBe(false));
});

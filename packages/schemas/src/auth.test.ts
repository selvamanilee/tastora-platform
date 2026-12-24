import { emailSchema, phoneSchema, registerSchema } from './auth';

describe('phoneSchema', () => {
  it.each(['9876543210', '09876543210', '+91 98765 43210', '919876543210', '(987) 654-3210'])(
    'reads %p as +919876543210',
    (value) => expect(phoneSchema.parse(value)).toBe('+919876543210'),
  );

  // A mobile number that itself begins with 91 must not lose its first digits.
  it('keeps a ten-digit number that starts with 91', () => {
    expect(phoneSchema.parse('9198765432')).toBe('+919198765432');
  });

  it.each(['', '12345', '5876543210', '+1 987 654 3210', '98765432101', 'abcdefghij'])(
    'rejects %p',
    (value) => expect(phoneSchema.safeParse(value).success).toBe(false),
  );
});

it('treats an email address as case-insensitive', () => {
  expect(emailSchema.parse('  Asha@Example.COM ')).toBe('asha@example.com');
});

it('rejects a registration that tries to name its own roles', () => {
  const input = { name: 'Asha', email: 'asha@example.com', password: 'long enough password' };
  expect(registerSchema.safeParse(input).success).toBe(true);
  expect(registerSchema.safeParse({ ...input, roles: ['admin'] }).success).toBe(false);
});

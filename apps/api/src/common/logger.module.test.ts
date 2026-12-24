import { hideLocation } from './logger.module';

it('keeps locations out of logged addresses', () => {
  expect(hideLocation('/restaurants?latitude=12.97&longitude=77.64&sort=rating')).toBe(
    '/restaurants?latitude=hidden&longitude=hidden&sort=rating',
  );
  expect(hideLocation('/restaurants?sort=rating&Longitude=77.64')).not.toContain('77.64');
  expect(hideLocation('/cuisines')).toBe('/cuisines');
});

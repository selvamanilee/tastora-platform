import { Logger } from '@nestjs/common';
import type { RedisService } from '../cache/redis.service';
import type { Env } from '../config/config.module';
import { RepeatedJobs } from './repeated-jobs';

class Jobs extends RepeatedJobs {
  constructor(
    redis: { set: jest.Mock },
    private readonly work: Record<string, () => Promise<void>>,
    env = 'production',
  ) {
    super('tests', { env: { NODE_ENV: env } as Env, redis: redis as unknown as RedisService });
  }
  protected steps() {
    return this.work;
  }
}

const errors = jest.spyOn(Logger.prototype, 'error').mockImplementation();
beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  errors.mockClear();
});

it('runs every minute, in the one API that gets the lock', async () => {
  const work = jest.fn().mockResolvedValue(undefined);
  const redis = { set: jest.fn().mockResolvedValueOnce('OK').mockResolvedValueOnce(null) };
  const jobs = new Jobs(redis, { work });
  jobs.onApplicationBootstrap();
  await jest.advanceTimersByTimeAsync(60_000);
  expect(redis.set).toHaveBeenCalledWith('tests:jobs', '1', 'PX', 54_000, 'NX');
  await jest.advanceTimersByTimeAsync(60_000);
  expect(redis.set).toHaveBeenCalledTimes(2);
  expect(work).toHaveBeenCalledTimes(1);
  await jobs.onModuleDestroy();
});

it('does not start again while it still runs, and is waited for when the API stops', async () => {
  let finish = () => {};
  const work = jest.fn(() => new Promise<void>((resolve) => (finish = resolve)));
  const jobs = new Jobs({ set: jest.fn().mockResolvedValue('OK') }, { work });
  jobs.onApplicationBootstrap();
  await jest.advanceTimersByTimeAsync(180_000);
  expect(work).toHaveBeenCalledTimes(1);

  let hasStopped = false;
  const stopping = jobs.onModuleDestroy().then(() => (hasStopped = true));
  await jest.advanceTimersByTimeAsync(120_000);
  expect(hasStopped).toBe(false);
  finish();
  await stopping;
  expect(work).toHaveBeenCalledTimes(1);
});

it('goes on after a step that fails, and after Redis was away', async () => {
  const later = jest.fn().mockResolvedValue(undefined);
  const redis = { set: jest.fn().mockRejectedValueOnce(new Error('away')).mockResolvedValue('OK') };
  const jobs = new Jobs(redis, { broken: () => Promise.reject(new Error('no')), later });
  jobs.onApplicationBootstrap();
  await jest.advanceTimersByTimeAsync(120_000);
  expect(later).toHaveBeenCalledTimes(1);
  expect(errors.mock.calls.flat()).toEqual([
    'Jobs did not start: Error: away',
    'broken: Error: no',
  ]);
  await jobs.onModuleDestroy();
});

it('leaves the clock alone in tests', () => {
  new Jobs({ set: jest.fn() }, {}, 'test').onApplicationBootstrap();
  expect(jest.getTimerCount()).toBe(0);
});

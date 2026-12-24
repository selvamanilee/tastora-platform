import { Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { RedisService } from '../cache/redis.service';
import type { Env } from '../config/config.module';

const EVERY_MS = 60_000;

/**
 * Work that runs every minute inside the API, not the worker, because it needs the same code and
 * database. Every step must be safe to run twice: the lock only saves work when there are several
 * APIs.
 */
export abstract class MinuteJobs implements OnApplicationBootstrap, OnModuleDestroy {
  protected readonly logger = new Logger(this.constructor.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;

  protected constructor(
    /** Also names the lock. */
    private readonly name: string,
    private readonly jobs: { env: Env; redis: RedisService },
  ) {}

  /** What to do, by name. One that fails does not stop the others. */
  protected abstract steps(): Record<string, () => Promise<void>>;

  onApplicationBootstrap(): void {
    // Tests call run() when they need it.
    if (this.jobs.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.running ??= this.tick().finally(() => {
        this.running = undefined;
      });
    }, EVERY_MS);
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  private async tick(): Promise<void> {
    try {
      const { redis } = this.jobs;
      const isMine = await redis.set(`${this.name}:jobs`, '1', 'PX', EVERY_MS - 5_000, 'NX');
      if (isMine) await this.run();
    } catch (error) {
      this.logger.error(`Jobs did not start: ${error}`);
    }
  }

  async run(): Promise<void> {
    for (const [step, work] of Object.entries(this.steps())) {
      try {
        await work();
      } catch (error) {
        this.logger.error(`${step}: ${error}`);
      }
    }
  }
}

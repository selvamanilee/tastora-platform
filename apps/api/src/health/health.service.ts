import { Injectable, Logger } from '@nestjs/common';
import {
  WORKER_HEARTBEAT_KEY,
  type PlatformStatus,
  type ServiceName,
  type ServiceState,
} from '@tastora/types';
import { RedisService } from '../cache/redis.service';
import { PrismaService } from '../database/prisma.service';

const CHECK_TIMEOUT_MS = 2_000;

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async check(): Promise<PlatformStatus> {
    const [database, cache, worker] = await Promise.all([
      this.probe('database', async () => {
        await this.prisma.$queryRaw`SELECT 1`;
        return true;
      }),
      this.probe('cache', async () => (await this.redis.ping()) === 'PONG'),
      this.probe('worker', async () => (await this.redis.exists(WORKER_HEARTBEAT_KEY)) === 1),
    ]);

    const canServe = database === 'up' && cache === 'up';
    return {
      status: !canServe ? 'down' : worker === 'up' ? 'ok' : 'degraded',
      services: { database, cache, worker },
      checkedAt: new Date().toISOString(),
    };
  }

  /** The reason for a failure goes to the logs only: this endpoint is public. */
  private async probe(name: ServiceName, isUp: () => Promise<boolean>): Promise<ServiceState> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`no answer in ${CHECK_TIMEOUT_MS} ms`)),
          CHECK_TIMEOUT_MS,
        );
      });
      return (await Promise.race([isUp(), timeout])) ? 'up' : 'down';
    } catch (error) {
      this.logger.warn(`${name} health check failed: ${String(error)}`);
      return 'down';
    } finally {
      clearTimeout(timer);
    }
  }
}

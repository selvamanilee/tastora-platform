import { Controller, Get, Header, HttpStatus, Inject, Res } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../auth/access.decorators';
import { ENV, type Env } from '../config/config.module';
import { LivenessDto, PlatformStatusDto } from './health.dto';
import { HealthService } from './health.service';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get()
  @SkipThrottle()
  @ApiOperation({ summary: 'Liveness: the API process is running' })
  @ApiOkResponse({ type: LivenessDto })
  live(): LivenessDto {
    return { status: 'ok', release: this.env.RELEASE ?? null };
  }

  @Get('ready')
  @SkipThrottle()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Readiness: 503 unless PostgreSQL and Redis are reachable' })
  @ApiOkResponse({ type: PlatformStatusDto })
  @ApiServiceUnavailableResponse({ type: PlatformStatusDto })
  async ready(@Res({ passthrough: true }) response: Response): Promise<PlatformStatusDto> {
    const status = await this.health.check();
    if (status.status === 'down') response.status(HttpStatus.SERVICE_UNAVAILABLE);
    return status;
  }

  @Get('status')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'State of each service, for status displays. Always 200' })
  @ApiOkResponse({ type: PlatformStatusDto })
  status(): Promise<PlatformStatusDto> {
    return this.health.check();
  }
}

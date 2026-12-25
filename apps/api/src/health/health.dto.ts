import { ApiProperty } from '@nestjs/swagger';
import type { PlatformStatus, ServiceState } from '@tastora/types';

const STATES: ServiceState[] = ['up', 'down'];

export class LivenessDto {
  @ApiProperty({ enum: ['ok'] })
  status: 'ok';

  @ApiProperty({ type: String, nullable: true, description: 'The deployed build' })
  release: string | null;
}

class ServicesDto {
  @ApiProperty({ enum: STATES })
  database: ServiceState;

  @ApiProperty({ enum: STATES })
  cache: ServiceState;

  @ApiProperty({ enum: STATES })
  worker: ServiceState;
}

export class PlatformStatusDto implements PlatformStatus {
  @ApiProperty({ enum: ['ok', 'degraded', 'down'] })
  status: PlatformStatus['status'];

  @ApiProperty({ type: ServicesDto })
  services: ServicesDto;

  @ApiProperty({ format: 'date-time' })
  checkedAt: string;
}

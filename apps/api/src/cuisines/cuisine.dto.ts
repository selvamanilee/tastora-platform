import { ApiProperty } from '@nestjs/swagger';
import type { Cuisine } from '@tastora/types';

export class CuisineDto implements Cuisine {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'South Indian' })
  name: string;

  @ApiProperty({ example: 'south-indian' })
  slug: string;
}

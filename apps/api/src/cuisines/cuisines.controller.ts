import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/access.decorators';
import { CuisineDto } from './cuisine.dto';
import { CuisinesService } from './cuisines.service';

@ApiTags('Cuisines')
@Public()
@Controller('cuisines')
export class CuisinesController {
  constructor(private readonly cuisines: CuisinesService) {}

  @Get()
  @ApiOperation({ summary: 'Active cuisines, in display order' })
  @ApiOkResponse({ type: CuisineDto, isArray: true })
  list(): Promise<CuisineDto[]> {
    return this.cuisines.listActive();
  }
}

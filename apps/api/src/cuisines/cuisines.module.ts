import { Module } from '@nestjs/common';
import { AdminCuisinesController } from './admin-cuisines.controller';
import { CuisinesController } from './cuisines.controller';
import { CuisinesService } from './cuisines.service';

@Module({
  controllers: [CuisinesController, AdminCuisinesController],
  providers: [CuisinesService],
})
export class CuisinesModule {}

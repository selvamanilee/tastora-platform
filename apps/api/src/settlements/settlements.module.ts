import { Module } from '@nestjs/common';
import { OrderingModule } from '../ordering/ordering.module';
import { RestaurantsModule } from '../restaurants/restaurants.module';
import { AdminSettlementsController } from './admin-settlements.controller';
import { OwnerSettlementsController } from './owner-settlements.controller';
import { SettlementsService } from './settlements.service';

@Module({
  imports: [OrderingModule, RestaurantsModule],
  controllers: [AdminSettlementsController, OwnerSettlementsController],
  providers: [SettlementsService],
})
export class SettlementsModule {}

import { Module } from '@nestjs/common';
import { RestaurantsModule } from '../restaurants/restaurants.module';
import { AnalyticsService } from './analytics.service';
import { ExportsService } from './exports.service';
import { FinanceService } from './finance.service';
import { ReportsController, RestaurantAnalyticsController } from './reports.controller';

@Module({
  imports: [RestaurantsModule],
  controllers: [ReportsController, RestaurantAnalyticsController],
  providers: [AnalyticsService, FinanceService, ExportsService],
})
export class ReportsModule {}

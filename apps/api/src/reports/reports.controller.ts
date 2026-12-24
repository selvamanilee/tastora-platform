import { Controller, Get, Header, Param, ParseEnumPipe, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiProduces, ApiTags } from '@nestjs/swagger';
import {
  analyticsSchema,
  dashboardSchema,
  type DayRangeInput,
  dayRangeSchema,
  financeReportSchema,
  restaurantAnalyticsSchema,
} from '@tastora/schemas';
import { type ExportName, EXPORTS, STAFF_PERMISSIONS } from '@tastora/types';
import type { Response } from 'express';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidQuery } from '../common/zod';
import { RestaurantAccessService } from '../restaurants/restaurant-access.service';
import { AnalyticsService } from './analytics.service';
import { ExportsService } from './exports.service';
import { FinanceService } from './finance.service';

const NAMES = Object.fromEntries(EXPORTS.map((name) => [name, name]));

@ApiTags('Admin: reports')
@ApiBearerAuth()
@RequirePermission('reports:read')
@Controller('admin')
export class ReportsController {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly finance: FinanceService,
    private readonly exports: ExportsService,
  ) {}

  @Get('dashboard')
  @RequirePermission(...STAFF_PERMISSIONS)
  @ApiOperation({ summary: 'What waits for staff, and how today is going' })
  @ApiContract({ response: dashboardSchema })
  dashboard(@Auth() { user }: Principal) {
    return this.analytics.dashboard(user);
  }

  @Get('analytics')
  @ApiOperation({ summary: 'Orders, sales and customers for some days' })
  @ApiContract({ query: dayRangeSchema, response: analyticsSchema })
  getAnalytics(@ValidQuery(dayRangeSchema) range: DayRangeInput) {
    return this.analytics.analytics(range);
  }

  @Get('finance')
  @ApiOperation({ summary: 'Where customers’ money went, checked against the records' })
  @ApiContract({ query: dayRangeSchema, response: financeReportSchema })
  getFinance(@ValidQuery(dayRangeSchema) range: DayRangeInput) {
    return this.finance.report(range);
  }

  @Get('exports/:name')
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('cache-control', 'no-store')
  @ApiOperation({ summary: 'Download records as CSV. This is recorded' })
  @ApiParam({ name: 'name', enum: EXPORTS })
  @ApiProduces('text/csv')
  @ApiContract({ query: dayRangeSchema })
  async export(
    @Auth() { user }: Principal,
    @Param('name', new ParseEnumPipe(NAMES)) name: ExportName,
    @ValidQuery(dayRangeSchema) range: DayRangeInput,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const csv = await this.exports.create(user.id, name, range);
    response.attachment(`tastora-${name}-${range.from}-to-${range.to}.csv`);
    return csv;
  }
}

@ApiTags('Restaurant: money')
@ApiBearerAuth()
@RequirePermission('restaurant:manage')
@Controller('restaurant/analytics')
export class RestaurantAnalyticsController {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly access: RestaurantAccessService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Your orders, dishes and earnings for some days' })
  @ApiContract({ query: dayRangeSchema, response: restaurantAnalyticsSchema })
  async get(@Auth() { user }: Principal, @ValidQuery(dayRangeSchema) range: DayRangeInput) {
    return this.analytics.restaurant(await this.access.idFor(user.id), range);
  }
}

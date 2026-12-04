import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { MetricsService, VIEWS_DAYS } from './metrics.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Section } from '../auth/sections';

/**
 * Просмотры для списков админки. Доступно тем, у кого есть хотя бы один
 * раздел контента — сейчас используется в новостях (`posts`).
 */
@Section('posts')
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  /**
   * GET /api/metrics/views?days=30
   * → { days, views: { '/post/<slug>': 3054 } }
   */
  @UseGuards(JwtAuthGuard)
  @Get('views')
  async getViews(@Query('days') daysQuery?: string) {
    const parsed = Number(daysQuery);
    const days =
      Number.isFinite(parsed) && parsed > 0
        ? Math.min(parsed, 365)
        : VIEWS_DAYS;
    return { days, views: await this.metricsService.getViews(days) };
  }
}

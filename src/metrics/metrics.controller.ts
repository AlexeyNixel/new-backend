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
   * GET /api/metrics/views?days=0
   * `days=0` — за всё время; без параметра — 30 дней.
   * → { days, views: { '/post/<slug>': 3054 }, status, error? }
   */
  @UseGuards(JwtAuthGuard)
  @Get('views')
  getViews(@Query('days') daysQuery?: string) {
    const parsed = Number(daysQuery);
    // 0 — валидное значение («всё время»), поэтому проверяем отдельно
    const days =
      daysQuery !== undefined && Number.isFinite(parsed) && parsed >= 0
        ? Math.min(parsed, 3650)
        : VIEWS_DAYS;
    return this.metricsService.getViews(days);
  }
}

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Просмотры страницы для списков админки (источник — self-hosted Umami).
 *
 * Отчёт Umami по умолчанию группирует события по `url_path` — пути без query,
 * поэтому ключом служит путь вида `/post/<slug>`. Токен API получаем
 * логином по учётке из env и держим в памяти, пока не истечёт.
 */

/** Сколько дней показывать по умолчанию */
export const VIEWS_DAYS = 30;

/** Токен живёт 24 часа; обновляем раньше, чтобы не ловить 401 на границе */
const TOKEN_TTL_MS = 55 * 60 * 1000;

/** Кэш ответа по одному окну — страницы списка дёргают эндпоинт подряд */
const CACHE_TTL_MS = 60 * 1000;

interface CacheEntry {
  expiresAt: number;
  views: Record<string, number>;
}

@Injectable()
export class MetricsService {
  private readonly logger = new Logger(MetricsService.name);
  private token: string | null = null;
  private tokenExpiresAt = 0;
  private cache = new Map<string, CacheEntry>();

  constructor(private readonly config: ConfigService) {}

  /**
   * Просмотры по путям за последние `days` дней: `{ '/post/slug': 3054 }`.
   * Если Umami не настроен или недоступен — пустая карта, а не ошибка:
   * список новостей должен открываться и без аналитики.
   */
  async getViews(days = VIEWS_DAYS): Promise<Record<string, number>> {
    const baseUrl = this.config.get<string>('UMAMI_BASE_URL');
    const websiteId = this.config.get<string>('UMAMI_WEBSITE_ID');
    if (!baseUrl || !websiteId) return {};

    const now = Date.now();
    const startAt = new Date(now - days * 24 * 60 * 60 * 1000);
    const cacheKey = `${websiteId}:${days}`;

    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > now) return cached.views;

    try {
      const token = await this.getToken();
      if (!token) return {};

      // Umami принимает ISO-даты и сам приводит их к времени сервера
      const url = new URL(
        `${baseUrl.replace(/\/+$/, '')}/api/websites/${websiteId}/metrics`,
      );
      url.searchParams.set('type', 'path');
      url.searchParams.set('startAt', startAt.toISOString());
      url.searchParams.set('endAt', new Date(now).toISOString());
      url.searchParams.set('limit', '500');

      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        this.logger.warn(`Umami metrics: HTTP ${response.status}`);
        return {};
      }

      const rows = (await response.json()) as Array<{
        x?: string | null;
        y?: number;
      }>;
      const views: Record<string, number> = {};
      for (const row of rows ?? []) {
        if (!row?.x) continue;
        views[row.x] = Number(row.y ?? 0);
      }

      this.cache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, views });
      return views;
    } catch (error) {
      // сеть / таймаут / не-JSON — админка не должна падать из-за аналитики
      this.logger.warn(`Umami metrics недоступны: ${(error as Error).message}`);
      return {};
    }
  }

  /** Токен API: логин по `UMAMI_USERNAME`/`UMAMI_PASSWORD`, кэш до истечения */
  private async getToken(): Promise<string | null> {
    if (this.token && this.tokenExpiresAt > Date.now()) return this.token;

    const baseUrl = this.config.get<string>('UMAMI_BASE_URL');
    const username = this.config.get<string>('UMAMI_USERNAME');
    const password = this.config.get<string>('UMAMI_PASSWORD');
    if (!baseUrl || !username || !password) {
      this.logger.warn(
        'Umami: не заданы UMAMI_BASE_URL / UMAMI_USERNAME / UMAMI_PASSWORD',
      );
      return null;
    }

    try {
      const response = await fetch(
        `${baseUrl.replace(/\/+$/, '')}/api/auth/login`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!response.ok) {
        this.logger.warn(`Umami login: HTTP ${response.status}`);
        return null;
      }
      const body = (await response.json()) as { token?: string };
      if (!body.token) {
        this.logger.warn('Umami login: в ответе нет token');
        return null;
      }
      this.token = body.token;
      this.tokenExpiresAt = Date.now() + TOKEN_TTL_MS;
      return this.token;
    } catch (error) {
      this.logger.warn(`Umami login недоступен: ${(error as Error).message}`);
      return null;
    }
  }
}

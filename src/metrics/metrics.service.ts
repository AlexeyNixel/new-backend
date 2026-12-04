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

/** Почему просмотров нет — чтобы в интерфейсе (и в логах) была понятная причина */
export type ViewsStatus =
  /** данные получены */
  | 'ok'
  /** не заданы UMAMI_* в окружении */
  | 'not-configured'
  /** не удалось получить токен (неверные учётка/пароль, сеть) */
  | 'auth-failed'
  /** Umami ответил ошибкой */
  | 'request-failed';

export interface ViewsResult {
  days: number;
  views: Record<string, number>;
  status: ViewsStatus;
  /** Сообщение для диагностики; в интерфейс не показывается дословно */
  error?: string;
}

interface CacheEntry {
  expiresAt: number;
  result: ViewsResult;
}

@Injectable()
export class MetricsService {
  private readonly logger = new Logger(MetricsService.name);
  private token: string | null = null;
  private tokenExpiresAt = 0;
  private cache = new Map<string, CacheEntry>();

  constructor(private readonly config: ConfigService) {}

  /**
   * Просмотры по путям: `{ '/post/slug': 3054 }`.
   * `days = 0` — за всё время (Umami: `startAt=0`).
   * Список новостей должен открываться и без аналитики, поэтому вместо
   * исключения отдаём пустую карту и причину в `status`/`error`.
   */
  async getViews(days = VIEWS_DAYS): Promise<ViewsResult> {
    const empty = (status: ViewsStatus, error?: string): ViewsResult => ({
      days,
      views: {},
      status,
      error,
    });

    const baseUrl = this.config.get<string>('UMAMI_BASE_URL');
    const websiteId = this.config.get<string>('UMAMI_WEBSITE_ID');
    if (!baseUrl || !websiteId) {
      return empty(
        'not-configured',
        'Не заданы UMAMI_BASE_URL и/или UMAMI_WEBSITE_ID',
      );
    }

    const now = Date.now();
    // 0 — «всё время»: Umami понимает startAt=0 как начало истории сайта
    const startAtMs = days > 0 ? now - days * 24 * 60 * 60 * 1000 : 0;
    const cacheKey = `${websiteId}:${days}`;

    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > now) return cached.result;

    try {
      const token = await this.getToken();
      if (!token) {
        return empty('auth-failed', 'Не удалось авторизоваться в Umami API');
      }

      // Umami ждёт unix-время в миллисекундах числом; ISO-строки он не разбирает
      // и отвечает 400, из-за чего колонка оставалась пустой
      const url = new URL(
        `${baseUrl.replace(/\/+$/, '')}/api/websites/${websiteId}/metrics`,
      );
      url.searchParams.set('type', 'path');
      url.searchParams.set('startAt', String(startAtMs));
      url.searchParams.set('endAt', String(now));
      url.searchParams.set('limit', '500');

      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        // тело ответа Umami объясняет причину (неверный type, пустой период и т.п.)
        const body = await response.text().catch(() => '');
        const error = `HTTP ${response.status}${body ? `: ${body.slice(0, 300)}` : ''}`;
        this.logger.warn(`Umami metrics: ${error}`);
        return empty('request-failed', error);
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

      const result: ViewsResult = { days, views, status: 'ok' };
      this.cache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, result });
      return result;
    } catch (error) {
      // сеть / таймаут / не-JSON — админка не должна падать из-за аналитики
      const message = (error as Error).message;
      this.logger.warn(`Umami metrics недоступны: ${message}`);
      return empty('request-failed', message);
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

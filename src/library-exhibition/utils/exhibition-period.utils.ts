import { BadRequestException } from '@nestjs/common';
import { DateTime } from 'luxon';

/**
 * Даты периода трактуем «наивно» в UTC — так же, как хранится время событий
 * и как его читает сайт (`useParseEventTime` берёт первые 19 символов ISO и
 * понимает их как настенные часы). Если разбирать дату без времени по
 * Новосибирску, при выводе на сайте день съехал бы на сутки назад.
 */
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface ExhibitionPeriod {
  startsAt: Date;
  endsAt: Date;
}

/** Как трактовать дату без времени: начало или конец суток */
export type PeriodEdge = 'start' | 'end';

/**
 * Приводит дату периода выставки к Date.
 * Принимает ISO-строку (с временем или без) либо YYYY-MM-DD.
 * Дата без времени — это целые сутки в UTC («наивная» нотация проекта):
 * для начала берётся 00:00, для окончания — 23:59:59.999, чтобы выставка
 * попадала в свой день при выводе на сайте.
 */
export function parseExhibitionDate(
  value: unknown,
  field: string,
  edge: PeriodEdge = 'start',
): Date {
  if (typeof value !== 'string' || !value.trim()) {
    throw new BadRequestException(
      `Поле «${field}» обязательно и должно быть датой в формате ISO или YYYY-MM-DD`,
    );
  }

  const trimmed = value.trim();
  const parsed = DateTime.fromISO(trimmed, { zone: 'utc' });
  if (!parsed.isValid) {
    throw new BadRequestException(
      `Поле «${field}» содержит некорректную дату: ${JSON.stringify(value)}`,
    );
  }

  let normalized = parsed;
  if (DATE_ONLY_PATTERN.test(trimmed)) {
    normalized = edge === 'end' ? parsed.endOf('day') : parsed.startOf('day');
  }

  return normalized.toUTC().toJSDate();
}

/** Окончание выставки не может быть раньше начала (равные даты допустимы) */
export function assertExhibitionPeriod(startsAt: Date, endsAt: Date): void {
  if (
    !(startsAt instanceof Date) ||
    Number.isNaN(startsAt.getTime()) ||
    !(endsAt instanceof Date) ||
    Number.isNaN(endsAt.getTime())
  ) {
    throw new BadRequestException('Период выставки содержит некорректную дату');
  }

  if (endsAt.getTime() < startsAt.getTime()) {
    throw new BadRequestException(
      'Окончание выставки не может быть раньше начала',
    );
  }
}

/** Разбирает и проверяет период из тела запроса */
export function resolveExhibitionPeriod(
  startsAt: unknown,
  endsAt: unknown,
): ExhibitionPeriod {
  const period: ExhibitionPeriod = {
    startsAt: parseExhibitionDate(startsAt, 'startsAt', 'start'),
    endsAt: parseExhibitionDate(endsAt, 'endsAt', 'end'),
  };
  assertExhibitionPeriod(period.startsAt, period.endsAt);
  return period;
}

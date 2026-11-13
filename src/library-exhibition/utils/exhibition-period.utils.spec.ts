import { BadRequestException } from '@nestjs/common';
import {
  assertExhibitionPeriod,
  parseExhibitionDate,
  resolveExhibitionPeriod,
} from './exhibition-period.utils';

describe('exhibition-period.utils', () => {
  describe('assertExhibitionPeriod', () => {
    it('пропускает окончание позже начала', () => {
      expect(() =>
        assertExhibitionPeriod(
          new Date('2026-11-13T10:00:00.000Z'),
          new Date('2026-11-20T10:00:00.000Z'),
        ),
      ).not.toThrow();
    });

    it('пропускает равные даты', () => {
      const date = new Date('2026-11-13T10:00:00.000Z');
      expect(() => assertExhibitionPeriod(date, date)).not.toThrow();
    });

    it('отклоняет окончание раньше начала', () => {
      expect(() =>
        assertExhibitionPeriod(
          new Date('2026-11-20T10:00:00.000Z'),
          new Date('2026-11-13T10:00:00.000Z'),
        ),
      ).toThrow(BadRequestException);
    });

    it('отклоняет некорректные даты', () => {
      expect(() =>
        assertExhibitionPeriod(new Date('мусор'), new Date()),
      ).toThrow(BadRequestException);
    });
  });

  describe('parseExhibitionDate', () => {
    it('принимает ISO-строку с временем и не меняет момент времени', () => {
      expect(
        parseExhibitionDate(
          '2026-11-13T10:00:00.000Z',
          'startsAt',
        ).toISOString(),
      ).toBe('2026-11-13T10:00:00.000Z');
    });

    it('дату без времени трактует как сутки в UTC (наивная нотация проекта)', () => {
      expect(
        parseExhibitionDate('2026-11-13', 'startsAt', 'start').toISOString(),
      ).toBe('2026-11-13T00:00:00.000Z');
      expect(
        parseExhibitionDate('2026-11-13', 'endsAt', 'end').toISOString(),
      ).toBe('2026-11-13T23:59:59.999Z');
    });

    it('отклоняет пустое значение и мусор', () => {
      expect(() => parseExhibitionDate('', 'startsAt')).toThrow(
        BadRequestException,
      );
      expect(() => parseExhibitionDate('не дата', 'startsAt')).toThrow(
        BadRequestException,
      );
      expect(() => parseExhibitionDate(123 as unknown, 'startsAt')).toThrow(
        BadRequestException,
      );
    });
  });

  describe('resolveExhibitionPeriod', () => {
    it('возвращает Date для начала и окончания', () => {
      const period = resolveExhibitionPeriod('2026-11-13', '2026-11-20');
      expect(period.startsAt).toBeInstanceOf(Date);
      expect(period.endsAt).toBeInstanceOf(Date);
      expect(period.startsAt.getTime()).toBeLessThan(period.endsAt.getTime());
    });

    it('отклоняет период, где окончание раньше начала', () => {
      expect(() => resolveExhibitionPeriod('2026-11-20', '2026-11-13')).toThrow(
        BadRequestException,
      );
    });
  });
});

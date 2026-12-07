/**
 * Удаляет из описаний событий старый блок «На это событие можно <a>купить билет</a> …»,
 * который бэкенд раньше дописывал в content при сохранении события.
 *
 *   npm run events:strip-ticket-block            — пробный запуск (только отчёт)
 *   npm run events:strip-ticket-block -- --apply — записать изменения в БД
 *
 * Блок теперь формирует сайт и только на странице «Пушкинская карта»,
 * а в описании он создавал дублирование и висел в календаре.
 * Скрипт идемпотентен: повторный запуск ничего не находит.
 */
import { NestFactory } from '@nestjs/core';
import { writeFileSync, mkdirSync } from 'fs';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../prisma.service';

// Тот же формат, что дописывал syncTicketBlock: только наш блок, авторские тексты не трогаем
const TICKET_BLOCK_SOURCE = String.raw`<p[^>]*>\s*На это событие\s+можно\s+<a[^>]*href\s*=\s*"[^"]*"[^>]*>\s*купить билет\s*<\/a>[^<]*<\/p>`;

async function main() {
  const apply = process.argv.includes('--apply');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const prisma = app.get(PrismaService);

  const events = await prisma.event.findMany({
    select: { id: true, title: true, content: true },
  });

  const changed: { id: string; title: string }[] = [];

  for (const event of events) {
    const content = event.content ?? '';
    const block = new RegExp(TICKET_BLOCK_SOURCE, 'gi');
    if (!block.test(content)) continue;

    const cleaned = content.replace(block, '').trimStart();
    changed.push({ id: event.id, title: event.title });

    if (apply) {
      await prisma.event.update({
        where: { id: event.id },
        data: { content: cleaned },
      });
    }
  }

  mkdirSync('temp', { recursive: true });
  const report = `temp/events-strip-ticket-block-${Date.now()}.json`;
  writeFileSync(report, JSON.stringify(changed, null, 2));

  console.log(
    `[events] всего событий ${events.length}, с блоком ${changed.length}, ${apply ? 'обновлено' : 'без записи (--apply не указан)'}`,
  );
  console.log(`[events] отчёт: ${report}`);

  // TypeORM с именованным подключением (sourceDB) падает на shutdown-хуке —
  // работа к этому моменту уже завершена, поэтому ошибку закрытия игнорируем
  await app.close().catch(() => undefined);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

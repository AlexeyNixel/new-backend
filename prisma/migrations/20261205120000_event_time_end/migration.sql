-- Время окончания события (необязательное, хранится так же «наивно», как eventTime)
-- AlterTable
ALTER TABLE `events` ADD COLUMN `eventTimeEnd` DATETIME(3) NULL;

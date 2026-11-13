import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from 'generated/prisma';
import { CreateLibraryExhibitionDto } from './dto/create-library-exhibition.dto';
import { UpdateLibraryExhibitionDto } from './dto/update-library-exhibition.dto';
import { PrismaService } from '../prisma.service';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { ResponseService } from '../common/services/response.service';
import {
  assertExhibitionPeriod,
  parseExhibitionDate,
  resolveExhibitionPeriod,
} from './utils/exhibition-period.utils';

/** Больше выставок в календаре за раз не отдаём */
const CALENDAR_LIMIT = 200;
const MAX_TITLE_LENGTH = 300;
const MAX_DESCRIPTION_LENGTH = 1000;

/**
 * Выставки в календаре — анонсы физических выставок в библиотеке
 * («сейчас можно прийти посмотреть картины»). Это не виртуальные выставки-файлы
 * (File.type = EXHIBITION, src/files/exhibitions.service.ts).
 */
@Injectable()
export class LibraryExhibitionService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly responseService: ResponseService,
  ) {}

  create(createDto: CreateLibraryExhibitionDto) {
    const period = resolveExhibitionPeriod(
      createDto.startsAt,
      createDto.endsAt,
    );
    return this.prismaService.libraryExhibition.create({
      data: {
        title: normalizeTitle(createDto.title),
        description: normalizeDescription(createDto.description),
        isHidden: !!createDto.isHidden,
        ...period,
      },
    });
  }

  /** Для сайта: только не скрытые, отсортированные по началу */
  async findAll(paginationQuery: PaginationQueryDto) {
    const { page = 1, limit = 10, search } = paginationQuery;
    const query = search?.trim();
    const where: Prisma.LibraryExhibitionWhereInput = {
      isHidden: false,
      ...(query && { title: { contains: query } }),
    };

    const [exhibitions, total] = await Promise.all([
      this.prismaService.libraryExhibition.findMany({
        where,
        skip: (+page - 1) * +limit,
        take: +limit,
        orderBy: { startsAt: 'asc' },
      }),
      this.prismaService.libraryExhibition.count({ where }),
    ]);

    return this.responseService.paginated(
      exhibitions,
      total,
      +page,
      +limit,
      'Выставки успешно найдены',
    );
  }

  /**
   * Календарь на главной: видимые выставки, которые пересекаются с периодом.
   * Пересечение: startsAt <= to и endsAt >= from. Без параметров — все видимые.
   * Ответ сайту: { data: LibraryExhibition[] } — массив без пагинации.
   */
  async findCalendar(from?: string, to?: string) {
    const where: Prisma.LibraryExhibitionWhereInput = { isHidden: false };
    if (to?.trim()) {
      where.startsAt = { lte: parseExhibitionDate(to, 'to', 'end') };
    }
    if (from?.trim()) {
      where.endsAt = { gte: parseExhibitionDate(from, 'from', 'start') };
    }

    const exhibitions = await this.prismaService.libraryExhibition.findMany({
      where,
      orderBy: { startsAt: 'asc' },
      take: CALENDAR_LIMIT,
    });

    return this.responseService.success(
      exhibitions,
      'Выставки успешно найдены',
    );
  }

  /** Для админки: все выставки, включая скрытые */
  async findAllAdmin(
    paginationQuery: PaginationQueryDto,
    status?: 'visible' | 'hidden',
  ) {
    const {
      page = 1,
      limit = 10,
      search,
      sortOrder = 'desc',
    } = paginationQuery;
    const query = search?.trim();
    const where: Prisma.LibraryExhibitionWhereInput = {};
    if (status === 'visible') where.isHidden = false;
    if (status === 'hidden') where.isHidden = true;
    if (query) where.title = { contains: query };

    const [exhibitions, total] = await Promise.all([
      this.prismaService.libraryExhibition.findMany({
        where,
        skip: (+page - 1) * +limit,
        take: +limit,
        orderBy: { startsAt: sortOrder === 'asc' ? 'asc' : 'desc' },
      }),
      this.prismaService.libraryExhibition.count({ where }),
    ]);

    return this.responseService.paginated(
      exhibitions,
      total,
      +page,
      +limit,
      'Выставки успешно найдены',
    );
  }

  async findOne(id: string) {
    const exhibition = await this.prismaService.libraryExhibition.findUnique({
      where: { id },
    });
    // 404 именно статусом: по этому id админка открывает модалку по deep-link,
    // и на «200 + message» она показала бы пустую существующую выставку
    if (!exhibition) {
      throw new NotFoundException(`Выставка с id ${id} не найдена`);
    }
    return {
      status: 200,
      data: exhibition,
    };
  }

  async update(id: string, updateDto: UpdateLibraryExhibitionDto) {
    const current = await this.prismaService.libraryExhibition.findUnique({
      where: { id },
    });
    if (!current) {
      throw new NotFoundException(`Выставка с id ${id} не найдена`);
    }

    // Если пришла только одна граница периода — сверяем её со второй из БД
    const startsAt =
      updateDto.startsAt === undefined
        ? current.startsAt
        : parseExhibitionDate(updateDto.startsAt, 'startsAt', 'start');
    const endsAt =
      updateDto.endsAt === undefined
        ? current.endsAt
        : parseExhibitionDate(updateDto.endsAt, 'endsAt', 'end');
    assertExhibitionPeriod(startsAt, endsAt);

    return this.prismaService.libraryExhibition.update({
      where: { id },
      data: {
        ...(updateDto.title !== undefined && {
          title: normalizeTitle(updateDto.title),
        }),
        ...(updateDto.description !== undefined && {
          description: normalizeDescription(updateDto.description),
        }),
        ...(updateDto.isHidden !== undefined && {
          isHidden: !!updateDto.isHidden,
        }),
        ...(updateDto.startsAt !== undefined && { startsAt }),
        ...(updateDto.endsAt !== undefined && { endsAt }),
      },
    });
  }
}

function normalizeTitle(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new BadRequestException('Название выставки обязательно');
  }
  const title = value.trim();
  if (title.length > MAX_TITLE_LENGTH) {
    throw new BadRequestException(
      `Название выставки не должно быть длиннее ${MAX_TITLE_LENGTH} символов`,
    );
  }
  return title;
}

function normalizeDescription(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new BadRequestException('Описание выставки должно быть строкой');
  }
  const description = value.trim();
  if (!description) return null;
  if (description.length > MAX_DESCRIPTION_LENGTH) {
    throw new BadRequestException(
      `Описание выставки не должно быть длиннее ${MAX_DESCRIPTION_LENGTH} символов`,
    );
  }
  return description;
}

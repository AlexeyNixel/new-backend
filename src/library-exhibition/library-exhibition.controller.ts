import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { LibraryExhibitionService } from './library-exhibition.service';
import { CreateLibraryExhibitionDto } from './dto/create-library-exhibition.dto';
import { UpdateLibraryExhibitionDto } from './dto/update-library-exhibition.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Audited } from '../common/decorators/audited.decorator';
import { AuditInterceptor } from '../common/interceptors/audit.interceptor';
import { Section } from '../auth/sections';

@Section('library-exhibitions')
@Controller('library-exhibition')
export class LibraryExhibitionController {
  constructor(
    private readonly libraryExhibitionService: LibraryExhibitionService,
  ) {}

  /**
   * Публичный: календарь на главной сайте.
   * Объявлен ДО :id, иначе Nest примет «calendar» за id.
   */
  @Get('calendar')
  findCalendar(@Query('from') from?: string, @Query('to') to?: string) {
    return this.libraryExhibitionService.findCalendar(from, to);
  }

  /** Админка: все выставки, включая скрытые. Объявлен ДО :id. */
  @UseGuards(JwtAuthGuard)
  @Get('admin')
  findAllAdmin(
    @Query() paginationQuery: PaginationQueryDto,
    @Query('status') status?: 'visible' | 'hidden',
  ) {
    return this.libraryExhibitionService.findAllAdmin(paginationQuery, status);
  }

  @UseGuards(JwtAuthGuard)
  @UseInterceptors(AuditInterceptor)
  @Audited('LibraryExhibition')
  @Post()
  create(@Body() createDto: CreateLibraryExhibitionDto) {
    return this.libraryExhibitionService.create(createDto);
  }

  /** Публичный: список анонсов (пагинация, поиск по названию) */
  @Get()
  findAll(@Query() paginationQuery: PaginationQueryDto) {
    return this.libraryExhibitionService.findAll(paginationQuery);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.libraryExhibitionService.findOne(id);
  }

  @UseGuards(JwtAuthGuard)
  @UseInterceptors(AuditInterceptor)
  @Audited('LibraryExhibition')
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateDto: UpdateLibraryExhibitionDto,
  ) {
    return this.libraryExhibitionService.update(id, updateDto);
  }
}

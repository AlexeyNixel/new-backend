import { Module } from '@nestjs/common';
import { LibraryExhibitionService } from './library-exhibition.service';
import { LibraryExhibitionController } from './library-exhibition.controller';
import { ResponseService } from '../common/services/response.service';

@Module({
  controllers: [LibraryExhibitionController],
  providers: [LibraryExhibitionService, ResponseService],
})
export class LibraryExhibitionModule {}

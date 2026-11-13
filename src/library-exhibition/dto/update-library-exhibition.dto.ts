import { PartialType } from '@nestjs/mapped-types';
import { CreateLibraryExhibitionDto } from './create-library-exhibition.dto';

export class UpdateLibraryExhibitionDto extends PartialType(
  CreateLibraryExhibitionDto,
) {}

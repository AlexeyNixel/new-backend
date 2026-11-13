export class CreateLibraryExhibitionDto {
  /** Название выставки (до 300 символов) */
  title: string;
  /** Короткое описание для карточки в календаре (до 1000 символов) */
  description?: string | null;
  /** Начало выставки: ISO-строка или YYYY-MM-DD */
  startsAt: string;
  /** Окончание выставки: ISO-строка или YYYY-MM-DD */
  endsAt: string;
  /** Скрыта с сайта */
  isHidden?: boolean;
}

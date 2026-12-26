import { IsBookDockFilter } from './book-dock-filter';

export class BookDockStatisticsQueryDto {
  @IsBookDockFilter()
  dock?: string;
}

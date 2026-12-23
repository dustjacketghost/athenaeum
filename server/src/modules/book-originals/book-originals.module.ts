import { Module } from '@nestjs/common';

import { BookModule } from '../book/book.module';
import { BookOriginalsController } from './book-originals.controller';
import { BookOriginalsRepository } from './book-originals.repository';
import { BookOriginalsService } from './book-originals.service';

/** Fork. Original file names, folders and details, saved when the Book Dock files a book. */
@Module({
  imports: [BookModule],
  controllers: [BookOriginalsController],
  providers: [BookOriginalsRepository, BookOriginalsService],
  exports: [BookOriginalsService],
})
export class BookOriginalsModule {}

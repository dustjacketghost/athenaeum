import { Module } from '@nestjs/common';

import { AudiobookModule } from '../audiobook/audiobook.module';
import { BookModule } from '../book/book.module';
import { LibraryModule } from '../library/library.module';
import { UserBookStatusModule } from '../user-book-status/user-book-status.module';
import { ReadHistoryImportController } from './read-history-import.controller';
import { ReadHistoryImportRepository } from './read-history-import.repository';
import { ReadHistoryImportService } from './read-history-import.service';

@Module({
  imports: [AudiobookModule, BookModule, LibraryModule, UserBookStatusModule],
  controllers: [ReadHistoryImportController],
  providers: [ReadHistoryImportRepository, ReadHistoryImportService],
})
export class ReadHistoryImportModule {}

import { Module } from '@nestjs/common';

import { BookModule } from '../book/book.module';
import { FileWriteModule } from '../file-write/file-write.module';
import { NotificationModule } from '../notification/notification.module';
import { ExplicitContentBulkController } from './explicit-content-bulk.controller';
import { ExplicitContentController } from './explicit-content.controller';
import { ExplicitContentRepository } from './explicit-content.repository';
import { ExplicitContentService } from './explicit-content.service';

/** Fork. The explicit flag on books; hiding them is the content filters' job. */
@Module({
  imports: [BookModule, FileWriteModule, NotificationModule],
  controllers: [ExplicitContentController, ExplicitContentBulkController],
  providers: [ExplicitContentRepository, ExplicitContentService],
  exports: [ExplicitContentService],
})
export class ExplicitContentModule {}

import { Module } from '@nestjs/common';

import { AppSettingsModule } from '../app-settings/app-settings.module';
import { BookModule } from '../book/book.module';
import { FileWriteModule } from '../file-write/file-write.module';
import { LibraryModule } from '../library/library.module';
import { MetadataHttpProviderModule } from '../metadata-http-provider/metadata-http-provider.module';
import { NotificationModule } from '../notification/notification.module';
import { ExplicitContentBulkController } from './explicit-content-bulk.controller';
import { ExplicitContentController } from './explicit-content.controller';
import { ExplicitContentRepository } from './explicit-content.repository';
import { ExplicitContentService } from './explicit-content.service';
import { RomanceIoChecksRepository } from './romance-io/romance-io-checks.repository';
import { RomanceIoExplicitController } from './romance-io/romance-io-explicit.controller';
import { RomanceIoExplicitService } from './romance-io/romance-io-explicit.service';
import { RomanceIoLinksController } from './romance-io/romance-io-links.controller';
import { RomanceIoLinksRepository } from './romance-io/romance-io-links.repository';
import { RomanceIoLinksService } from './romance-io/romance-io-links.service';

/** Fork. The explicit flag on books; hiding them is the content filters' job. */
@Module({
  imports: [AppSettingsModule, BookModule, FileWriteModule, LibraryModule, MetadataHttpProviderModule, NotificationModule],
  controllers: [ExplicitContentController, ExplicitContentBulkController, RomanceIoExplicitController, RomanceIoLinksController],
  providers: [
    ExplicitContentRepository,
    ExplicitContentService,
    RomanceIoChecksRepository,
    RomanceIoExplicitService,
    RomanceIoLinksRepository,
    RomanceIoLinksService,
  ],
  exports: [ExplicitContentService],
})
export class ExplicitContentModule {}

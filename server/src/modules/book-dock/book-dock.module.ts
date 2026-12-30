import { PathModule } from '../path/path.module';
import { Module, forwardRef } from '@nestjs/common';

import { SelfWriteRegistryModule } from '../../common/self-write-registry.module';
import { AppSettingsModule } from '../app-settings/app-settings.module';
import { SetupOverviewModule } from '../setup-overview/setup-overview.module';
import { AuthModule } from '../auth/auth.module';
import { BookModule } from '../book/book.module';
import { FileWriteModule } from '../file-write/file-write.module';
import { LibraryModule } from '../library/library.module';
import { MetadataFetchModule } from '../metadata-fetch/metadata-fetch.module';
import { MetadataModule } from '../metadata/metadata.module';
import { MetadataScoreModule } from '../metadata-score/metadata-score.module';
import { NameRulesModule } from '../name-rules/name-rules.module';
import { NotificationModule } from '../notification/notification.module';
import { ScannerModule } from '../scanner/scanner.module';
import { UploadModule } from '../upload/upload.module';
import { UserModule } from '../user/user.module';
import { AgeGroupsModule } from '../age-groups/age-groups.module';
import { ChapterEditorModule } from '../chapter-editor/chapter-editor.module';
import { BookMetadataLockModule } from '../book-metadata-lock/book-metadata-lock.module';
import { CustomMetadataModule } from '../custom-metadata/custom-metadata.module';
import { ExplicitContentModule } from '../explicit-content/explicit-content.module';
import { BookOriginalsModule } from '../book-originals/book-originals.module';
import { BookDockController } from './book-dock.controller';
import { BookDockSetupFlow } from './book-dock.setup-flow';
import { BookDockDigestService } from './book-dock-digest.service';
import { BookDockDuplicateService } from './book-dock-duplicate.service';
import { BookDockEventsService } from './book-dock-events.service';
import { BookDockExtrasService } from './book-dock-extras.service';
import { BookDockKeptFilesRepository } from './book-dock-kept-files.repository';
import { BookDockKeptFilesService } from './book-dock-kept-files.service';
import { BookDockFilingRunsService } from './book-dock-filing-runs.service';
import { BookDockFinalizeService } from './book-dock-finalize.service';
import { BookDockCombineService } from './book-dock-combine.service';
import { BookDockGateway } from './book-dock.gateway';
import { BookDockIngestService } from './book-dock-ingest.service';
import { BookDockJoinService } from './book-dock-join.service';
import { BookDockMetadataService } from './book-dock-metadata.service';
import { BookDockMissedMatchService } from './book-dock-missed-match.service';
import { BookDockRescoreService } from './book-dock-rescore.service';
import { BookDockProcessingStateService } from './book-dock-processing-state.service';
import { BookDockWatcherService } from './book-dock-watcher.service';
import { BookDockOriginalsService } from './book-dock-originals.service';
import { BookDockPathsService } from './book-dock-paths.service';
import { BookDockService } from './book-dock.service';
import { BookDockRepository } from './book-dock.repository';
import { LibraryDockController } from './library-dock.controller';
import { LibraryDockRegistry } from './library-dock-registry.service';
import { LibraryDockService } from './library-dock.service';
import { LibraryDockRepository } from './library-dock.repository';

@Module({
  imports: [
    PathModule,
    SetupOverviewModule,
    UploadModule,
    ScannerModule,
    AuthModule,
    BookModule,
    FileWriteModule,
    LibraryModule,
    MetadataFetchModule,
    MetadataModule,
    MetadataScoreModule,
    NameRulesModule,
    forwardRef(() => NotificationModule),
    AppSettingsModule,
    UserModule,
    SelfWriteRegistryModule,
    AgeGroupsModule,
    ChapterEditorModule,
    BookMetadataLockModule,
    CustomMetadataModule,
    ExplicitContentModule,
    BookOriginalsModule,
  ],
  controllers: [BookDockController, LibraryDockController],
  providers: [
    BookDockSetupFlow,
    BookDockService,
    BookDockRepository,
    LibraryDockRepository,
    LibraryDockRegistry,
    LibraryDockService,
    BookDockEventsService,
    BookDockExtrasService,
    BookDockIngestService,
    BookDockMetadataService,
    BookDockProcessingStateService,
    BookDockFilingRunsService,
    BookDockFinalizeService,
    BookDockCombineService,
    BookDockJoinService,
    BookDockDuplicateService,
    BookDockMissedMatchService,
    BookDockRescoreService,
    BookDockDigestService,
    BookDockKeptFilesRepository,
    BookDockKeptFilesService,
    BookDockOriginalsService,
    BookDockPathsService,
    BookDockWatcherService,
    BookDockGateway,
  ],
  exports: [BookDockService, BookDockRepository, BookDockEventsService, BookDockFinalizeService, BookDockIngestService],
})
export class BookDockModule {}

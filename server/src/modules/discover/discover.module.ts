import { Module } from '@nestjs/common';
import { BookModule } from '../book/book.module';
import { CollectionModule } from '../collection/collection.module';
import { CoverModule } from '../cover/cover.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { LibraryModule } from '../library/library.module';
import { MetadataFetchModule } from '../metadata-fetch/metadata-fetch.module';
import { AppSettingsModule } from '../app-settings/app-settings.module';
import { NewReleasesModule } from '../new-releases/new-releases.module';
import { BookRequestModule } from '../book-request/book-request.module';
import { SmartScopeModule } from '../smart-scope/smart-scope.module';
import { DiscoveryConfigController } from './discovery-config.controller';
import { DiscoverHubController } from './discover-hub.controller';
import { DiscoverHubRepository } from './discover-hub.repository';
import { DiscoverHubService } from './discover-hub.service';
import { DiscoverController } from './discover.controller';
import { DiscoverRepository } from './discover.repository';
import { DiscoverService } from './discover.service';

@Module({
  imports: [
    BookModule,
    CollectionModule,
    CoverModule,
    DashboardModule,
    LibraryModule,
    MetadataFetchModule,
    AppSettingsModule,
    SmartScopeModule,
    NewReleasesModule,
    BookRequestModule,
  ],
  controllers: [DiscoverController, DiscoveryConfigController, DiscoverHubController],
  providers: [DiscoverRepository, DiscoverService, DiscoverHubRepository, DiscoverHubService],
})
export class DiscoverModule {}

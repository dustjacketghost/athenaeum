import { Module } from '@nestjs/common';

import { AchievementModule } from '../achievement/achievement.module';
import { AgeGroupsCoreModule } from '../age-groups/age-groups-core.module';
import { BookMetadataLockModule } from '../book-metadata-lock/book-metadata-lock.module';
import { FileWriteModule } from '../file-write/file-write.module';
import { MetadataModule } from '../metadata/metadata.module';
import { MetadataScoreModule } from '../metadata-score/metadata-score.module';
import { TaxonomyListsAdminService } from './taxonomy-lists-admin.service';
import { TaxonomyListsCoreModule } from './taxonomy-lists-core.module';
import { TaxonomyListsController } from './taxonomy-lists.controller';
import { TaxonomyTidyService } from './taxonomy-tidy.service';

/** Fork. The settings page's side of the genre and tag lists. */
@Module({
  imports: [
    AchievementModule,
    AgeGroupsCoreModule,
    BookMetadataLockModule,
    FileWriteModule,
    MetadataModule,
    MetadataScoreModule,
    TaxonomyListsCoreModule,
  ],
  controllers: [TaxonomyListsController],
  providers: [TaxonomyListsAdminService, TaxonomyTidyService],
})
export class TaxonomyListsModule {}

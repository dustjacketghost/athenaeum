import { Module } from '@nestjs/common';

import { BookModule } from '../book/book.module';
import { MetadataScoreModule } from '../metadata-score/metadata-score.module';
import { AgeGroupsCoreModule } from './age-groups-core.module';
import { AgeGroupsController } from './age-groups.controller';
import { AgeGroupsService } from './age-groups.service';
import { BookAgeGroupController } from './book-age-group.controller';
import { UserAgeGroupLimitController } from './user-age-group-limit.controller';

/** Fork. Who books are written for; hiding them from limited people is the content filters' job. */
@Module({
  imports: [AgeGroupsCoreModule, BookModule, MetadataScoreModule],
  controllers: [AgeGroupsController, BookAgeGroupController, UserAgeGroupLimitController],
  providers: [AgeGroupsService],
  exports: [AgeGroupsService],
})
export class AgeGroupsModule {}

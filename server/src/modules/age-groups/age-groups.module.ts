import { Module } from '@nestjs/common';

import { BookModule } from '../book/book.module';
import { AgeGroupsController } from './age-groups.controller';
import { AgeGroupsRepository } from './age-groups.repository';
import { AgeGroupsService } from './age-groups.service';
import { BookAgeGroupController } from './book-age-group.controller';
import { UserAgeGroupLimitController } from './user-age-group-limit.controller';

/** Fork. Who books are written for; hiding them from limited people is the content filters' job. */
@Module({
  imports: [BookModule],
  controllers: [AgeGroupsController, BookAgeGroupController, UserAgeGroupLimitController],
  providers: [AgeGroupsRepository, AgeGroupsService],
  exports: [AgeGroupsService],
})
export class AgeGroupsModule {}

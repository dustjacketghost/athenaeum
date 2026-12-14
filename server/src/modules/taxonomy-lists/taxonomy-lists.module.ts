import { Module } from '@nestjs/common';

import { AgeGroupsCoreModule } from '../age-groups/age-groups-core.module';
import { BookModule } from '../book/book.module';
import { TaxonomyListsAdminService } from './taxonomy-lists-admin.service';
import { TaxonomyListsCoreModule } from './taxonomy-lists-core.module';
import { TaxonomyListsController } from './taxonomy-lists.controller';

/** Fork. The settings page's side of the genre and tag lists. */
@Module({
  imports: [AgeGroupsCoreModule, BookModule, TaxonomyListsCoreModule],
  controllers: [TaxonomyListsController],
  providers: [TaxonomyListsAdminService],
})
export class TaxonomyListsModule {}

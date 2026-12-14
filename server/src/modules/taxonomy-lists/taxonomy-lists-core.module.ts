import { Module } from '@nestjs/common';

import { AgeGroupsCoreModule } from '../age-groups/age-groups-core.module';
import { AppSettingsModule } from '../app-settings/app-settings.module';
import { TaxonomyListsRepository } from './taxonomy-lists.repository';
import { TaxonomyListsService } from './taxonomy-lists.service';

/** Fork. The lists and their resolver, for the metadata writes that apply them. */
@Module({
  imports: [AgeGroupsCoreModule, AppSettingsModule],
  providers: [TaxonomyListsRepository, TaxonomyListsService],
  exports: [TaxonomyListsRepository, TaxonomyListsService],
})
export class TaxonomyListsCoreModule {}

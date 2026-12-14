import { Module } from '@nestjs/common';

import { AppSettingsModule } from '../app-settings/app-settings.module';
import { TaxonomyListsCoreModule } from '../taxonomy-lists/taxonomy-lists-core.module';
import { GenrePolicyController } from './genre-policy.controller';
import { GenrePolicyService } from './genre-policy.service';

@Module({
  imports: [AppSettingsModule, TaxonomyListsCoreModule],
  controllers: [GenrePolicyController],
  providers: [GenrePolicyService],
  exports: [GenrePolicyService],
})
export class GenrePolicyModule {}

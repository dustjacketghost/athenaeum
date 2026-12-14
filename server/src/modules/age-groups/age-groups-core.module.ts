import { Module } from '@nestjs/common';

import { AgeGroupsRepository } from './age-groups.repository';

/** Fork. The age group tables alone, for modules that sit below the book module (metadata writes). */
@Module({
  providers: [AgeGroupsRepository],
  exports: [AgeGroupsRepository],
})
export class AgeGroupsCoreModule {}

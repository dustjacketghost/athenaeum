import { Module } from '@nestjs/common';

import { YearReviewModule } from '../year-review/year-review.module';
import { YearReviewAppController } from './year-review-app.controller';

/** Fork. Year in Review without App Attest, for the website and the fork's own app. */
@Module({
  imports: [YearReviewModule],
  controllers: [YearReviewAppController],
})
export class YearReviewAppModule {}

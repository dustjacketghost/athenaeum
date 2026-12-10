import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import type { YearReviewResponse } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { YearReviewService } from '../year-review/year-review.service';

/**
 * Fork. Upstream's Year in Review for the website and the fork's own Android app, which cannot
 * pass App Attest. Same answer and cache as `GET /mobile/year-review/:year`, as
 * docs/APP_ATTESTATION.md allows for a fork's own routes.
 */
@Controller('year-review')
export class YearReviewAppController {
  constructor(private readonly yearReview: YearReviewService) {}

  @Get(':year')
  getYear(@Param('year', ParseIntPipe) year: number, @CurrentUser() user: RequestUser): Promise<YearReviewResponse> {
    return this.yearReview.getYear(user, year);
  }
}

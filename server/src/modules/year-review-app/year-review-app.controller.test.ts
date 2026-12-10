import { GUARDS_METADATA } from '@nestjs/common/constants';
import type { YearReviewResponse } from '@bookorbit/types';

import type { RequestUser } from '../../common/types/request-user';
import type { YearReviewService } from '../year-review/year-review.service';
import { YearReviewAppController } from './year-review-app.controller';

const user = { id: 5 } as RequestUser;

describe('YearReviewAppController', () => {
  it('has no App Attest guard', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, YearReviewAppController)).toBeUndefined();
    expect(Reflect.getMetadata(GUARDS_METADATA, YearReviewAppController.prototype.getYear)).toBeUndefined();
  });

  it("answers the signed-in reader's year", async () => {
    const review = { year: 2026 } as YearReviewResponse;
    const getYear = vi.fn().mockResolvedValue(review);
    const controller = new YearReviewAppController({ getYear } as unknown as YearReviewService);

    await expect(controller.getYear(2026, user)).resolves.toBe(review);
    expect(getYear).toHaveBeenCalledWith(user, 2026);
  });
});

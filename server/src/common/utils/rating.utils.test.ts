import { PERSONAL_RATING_VALUES } from '@bookorbit/types';
import { describe, expect, it } from 'vitest';

import { ratingColumns } from './rating.utils';

describe('ratingColumns', () => {
  it('keeps whole stars in rating alone', () => {
    expect(ratingColumns(4)).toEqual({ rating: 4, ratingExact: null });
    expect(ratingColumns(null)).toEqual({ rating: null, ratingExact: null });
  });

  it('keeps half stars rounding up, as before', () => {
    expect(ratingColumns(3.5)).toEqual({ rating: 4, ratingExact: 3.5 });
    expect(ratingColumns(0.5)).toEqual({ rating: 1, ratingExact: 0.5 });
  });

  it('rounds quarter and eighth steps to the nearest whole star, never below one', () => {
    expect(ratingColumns(4.25)).toEqual({ rating: 4, ratingExact: 4.25 });
    expect(ratingColumns(4.75)).toEqual({ rating: 5, ratingExact: 4.75 });
    expect(ratingColumns(4.125)).toEqual({ rating: 4, ratingExact: 4.125 });
    expect(ratingColumns(0.25)).toEqual({ rating: 1, ratingExact: 0.25 });
    expect(ratingColumns(0.125)).toEqual({ rating: 1, ratingExact: 0.125 });
  });

  it('accepts every eighth-star step from 0.125 to 5', () => {
    expect(PERSONAL_RATING_VALUES).toHaveLength(40);
    expect(PERSONAL_RATING_VALUES[0]).toBe(0.125);
    expect(PERSONAL_RATING_VALUES.at(-1)).toBe(5);
    expect(PERSONAL_RATING_VALUES).toContain(4.25);
    expect(PERSONAL_RATING_VALUES).toContain(4.5);
  });
});

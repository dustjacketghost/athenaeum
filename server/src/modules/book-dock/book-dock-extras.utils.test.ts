import type { BookDockMetadata } from '@bookorbit/types';

import { copyDockExtras, withRatingOwner } from './book-dock-extras.utils';

describe('copyDockExtras', () => {
  it('keeps the Book Dock extras that have a usable shape', () => {
    const target: BookDockMetadata = {};
    copyDockExtras(
      {
        explicit: true,
        ageGroupId: 3,
        rating: 5,
        ratingUserId: 2,
        customMetadata: [
          { fieldId: 1, value: 'Signed' },
          { fieldId: 2, value: 4 },
          { fieldId: 3, value: null },
          { fieldId: 0, value: 'bad id' },
          { fieldId: 4, value: { nested: true } },
          'junk',
        ],
        lockedFields: ['title', 'title', 'notAField', 'cover'],
        coverUploaded: true,
      },
      target,
    );

    expect(target).toEqual({
      explicit: true,
      ageGroupId: 3,
      rating: 5,
      ratingUserId: 2,
      customMetadata: [
        { fieldId: 1, value: 'Signed' },
        { fieldId: 2, value: 4 },
        { fieldId: 3, value: null },
      ],
      lockedFields: ['title', 'cover'],
      coverUploaded: true,
    });
  });

  it('leaves out values of the wrong type and keeps explicit clears', () => {
    const target: BookDockMetadata = {};
    copyDockExtras({ explicit: 'yes', ageGroupId: -1, rating: 6, ratingUserId: 1.5, customMetadata: null, lockedFields: null }, target);

    expect(target).toEqual({ customMetadata: null, lockedFields: null });

    const cleared: BookDockMetadata = {};
    copyDockExtras({ explicit: null, ageGroupId: null, rating: null }, cleared);
    expect(cleared).toEqual({ explicit: null, ageGroupId: null, rating: null });
  });
});

describe('withRatingOwner', () => {
  it('gives a new or changed rating to the person saving it', () => {
    expect(withRatingOwner({ rating: 3 }, null, 7)).toEqual({ rating: 3, ratingUserId: 7 });
    expect(withRatingOwner({ rating: 4 }, { rating: 3, ratingUserId: 2 }, 7)).toEqual({ rating: 4, ratingUserId: 7 });
  });

  it('keeps an unchanged rating with the person who gave it', () => {
    expect(withRatingOwner({ rating: 3, ratingUserId: 9 }, { rating: 3, ratingUserId: 2 }, 7)).toEqual({ rating: 3, ratingUserId: 2 });
  });

  it('clears the owner with the rating', () => {
    expect(withRatingOwner({ rating: null, ratingUserId: 2 }, { rating: 3, ratingUserId: 2 }, 7)).toEqual({ rating: null, ratingUserId: null });
    expect(withRatingOwner({ title: 'Dune', ratingUserId: 2 }, null, 7)).toEqual({ title: 'Dune' });
  });
});

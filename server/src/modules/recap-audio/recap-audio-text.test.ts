import type { SeriesRecapBook, SeriesRecapResponse } from '@bookorbit/types';

import { previouslyText, recapChunks, spokenRecap, writableEarlierBook } from './recap-audio-text';

function book(bookId: number, recap: string | null, hasGuide = true): SeriesRecapBook {
  return {
    bookId,
    title: `Book ${bookId}`,
    seriesIndex: String(bookId),
    hasGuide,
    recap: recap === null ? null : ({ text: recap, writtenAt: '2026-12-01T00:00:00Z', outdated: false } as SeriesRecapBook['recap']),
    cast: [],
  };
}

function answer(earlier: SeriesRecapBook[], storySoFar: { text: string; outdated: boolean } | null = null, canWrite = true): SeriesRecapResponse {
  return {
    canWrite,
    series: [
      {
        seriesId: 1,
        seriesName: 'The Saga',
        seriesIndex: '3',
        earlier,
        storySoFar: storySoFar && { ...storySoFar, writtenAt: '2026-12-01T00:00:00Z', bookCount: 2 },
      },
    ],
  };
}

describe('previouslyText', () => {
  it('reads the story so far when it is up to date', () => {
    const text = previouslyText(answer([book(1, 'One.'), book(2, 'Two.')], { text: 'All of it.', outdated: false }));
    expect(text).toMatchObject({ seriesName: 'The Saga', bookTitle: null, text: 'All of it.' });
    expect(text?.spoken).toBe('Previously in The Saga.\nAll of it.');
  });

  it('else reads the nearest earlier recap', () => {
    expect(previouslyText(answer([book(1, 'One.'), book(2, null)], { text: 'Old.', outdated: true }))).toMatchObject({
      bookTitle: 'Book 1',
      text: 'One.',
    });
  });

  it('is null without any recap', () => {
    expect(previouslyText(answer([book(1, null), book(2, null)]))).toBeNull();
    expect(previouslyText({ series: [], canWrite: true })).toBeNull();
  });
});

describe('writableEarlierBook', () => {
  it('offers the nearest earlier book with a guide when the caller may write', () => {
    expect(writableEarlierBook(answer([book(1, null), book(2, null)]))).toEqual({ bookId: 2, title: 'Book 2' });
    expect(writableEarlierBook(answer([book(1, null), book(2, null, false)]))).toBeNull();
    expect(writableEarlierBook(answer([book(2, null)], null, false))).toBeNull();
  });
});

describe('spokenRecap', () => {
  it('turns list lines into sentences and drops markdown marks', () => {
    expect(spokenRecap('S', 'Ada left **home**.\n\nWhere things stand:\n- Ada is lost\n* Bo waits!')).toBe(
      'Previously in S.\nAda left home.\nWhere things stand:\nAda is lost.\nBo waits!',
    );
  });
});

describe('recapChunks', () => {
  it('keeps chunks under the limit at sentence ends', () => {
    const text = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} is here.`).join(' ');
    const chunks = recapChunks(text, 200);
    expect(chunks.every((c) => c.length <= 200)).toBe(true);
    expect(chunks.join(' ')).toBe(text);
  });

  it('splits a sentence longer than the limit at a space', () => {
    const long = 'word '.repeat(100).trim();
    const chunks = recapChunks(long, 120);
    expect(chunks.every((c) => c.length <= 120)).toBe(true);
    expect(chunks.join(' ')).toBe(long);
  });
});

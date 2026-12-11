import { describe, expect, it } from 'vitest';

import { findQuote, finishScenes, locateScenes, storyFraction, type FoundScene, type LocatablePassage } from './scene-skip-locate';

function passage(s: number, start: number, raw: string): LocatablePassage {
  return { s, start, end: start + raw.length, raw, text: raw.replace(/\s+/g, ' ').trim() };
}

describe('findQuote', () => {
  it('finds a quote despite case, curly quotes and spacing', () => {
    const text = 'He said, “Come  here.” She went.';
    const found = findQuote(text, '"come here." she', 'start');
    expect(found).not.toBeNull();
    expect(text.slice(found!.from, found!.to)).toBe('Come  here.” She');
  });

  it('falls back to the start of a long quote whose end was reworded', () => {
    const text = 'The door closed behind them and the room went quiet as the candle burned low on the table. Later.';
    const quote = 'The door closed behind them and the room went quiet as the candle guttered and died away in the dark.';
    const found = findQuote(text, quote, 'start');
    expect(found?.from).toBe(0);
  });

  it('answers null when the quote is not there', () => {
    expect(findQuote('Nothing to see.', 'Something else entirely', 'start')).toBeNull();
  });
});

describe('block breaks', () => {
  it('matches a quote across paragraphs the raw text runs together', () => {
    const raw = 'Before.She drew himcloser and kissed him.After.';
    const breaks = [7, 19, 41];
    expect(findQuote(raw, 'She drew him closer', 'start')).toBeNull();
    const found = findQuote(raw, 'She drew him closer', 'start', breaks);
    expect(raw.slice(found!.from, found!.to)).toBe('She drew himcloser');
  });

  it('places a scene and keeps its sentences apart at block starts', () => {
    const raw = 'Before.She drew himcloser and kissed him.After.';
    const found = locateScenes({ ...passage(2, 100, raw), breaks: [7, 19, 41] }, [
      { first: 'She drew him closer', last: 'him closer and kissed him.' },
    ]);
    expect(found).toEqual([{ section: 2, start: 107, endSection: 2, end: 141, first: 'She drew him closer', last: 'him closer and kissed him.' }]);
  });
});

describe('locateScenes', () => {
  const raw = 'They talked at dinner.Then he took her hand.   It went on.Afterwards they slept.Morning came.';
  const p = passage(2, 100, raw);

  it('maps the first and last sentences to raw offsets', () => {
    const [scene] = locateScenes(p, [{ first: 'Then he took her hand.', last: 'Afterwards they slept.' }]);
    expect(scene).toMatchObject({ section: 2, start: 100 + raw.indexOf('Then'), endSection: 2, end: 100 + raw.indexOf('Morning') });
    expect(scene.first).toBe('Then he took her hand.');
  });

  it('counts raw whitespace the model text collapsed', () => {
    const [scene] = locateScenes(p, [{ first: 'It went on.', last: null }]);
    expect(scene.start).toBe(100 + raw.indexOf('It went'));
    expect(scene.end).toBe(p.end);
  });

  it('keeps the book wording of the last sentence', () => {
    const [scene] = locateScenes(p, [{ first: 'then he took her hand', last: 'AFTERWARDS THEY SLEPT' }]);
    expect(scene.last).toBe('Afterwards they slept.');
  });

  it('drops a scene whose first sentence is not in the passage', () => {
    expect(locateScenes(p, [{ first: 'Not in this book at all.', last: null }])).toEqual([]);
  });

  it('reads past soft hyphens and letters that lower-case to two units', () => {
    const text = 'İ said. A won\u00ADderful night began.';
    const [scene] = locateScenes(passage(0, 0, text), [{ first: 'A wonderful night began.', last: null }]);
    expect(scene.start).toBe(text.indexOf('A won'));
  });
});

describe('finishScenes', () => {
  const ranges = [
    { s: 1, start: 0, end: 1000 },
    { s: 2, start: 0, end: 1000 },
  ];
  const scene = (section: number, start: number, end: number): FoundScene => ({ section, start, endSection: section, end, first: 'a', last: 'b' });

  it('orders scenes and adds their shares of the book', () => {
    const scenes = finishScenes([scene(2, 500, 600), scene(1, 0, 100)], ranges);
    expect(scenes.map((s) => [s.from, s.to])).toEqual([
      [0, 0.05],
      [0.75, 0.8],
    ]);
  });

  it('joins scenes split by a passage break, also across sections', () => {
    const scenes = finishScenes([scene(1, 800, 1000), scene(2, 0, 300)], ranges);
    expect(scenes).toHaveLength(1);
    expect(scenes[0]).toMatchObject({ section: 1, start: 800, endSection: 2, end: 300 });
  });

  it('keeps scenes far apart separate', () => {
    expect(finishScenes([scene(1, 0, 100), scene(1, 600, 700)], ranges)).toHaveLength(2);
  });

  it('measures offsets against the story ranges', () => {
    expect(storyFraction(ranges, 2, 0)).toBe(0.5);
    expect(storyFraction(ranges, 9, 0)).toBe(1);
  });
});

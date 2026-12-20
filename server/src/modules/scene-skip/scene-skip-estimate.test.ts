import { describe, expect, it } from 'vitest';

import { estimateScanCost, knownWords, textSizeOfWords } from './scene-skip-estimate';

describe('scene skip estimates', () => {
  it('prefers the cost of earlier scans on the model', () => {
    const guess = estimateScanCost(1_000_000, 100, { scans: 2, costMicros: 20_000, chars: 2_000_000 }, { input: 1, output: 1 });
    expect(guess).toEqual({ cost: 0.01, basis: 'history' });
  });

  it('works from the model prices before any scan has finished', () => {
    const guess = estimateScanCost(900_000, 100, { scans: 0, costMicros: 0, chars: 0 }, { input: 0.1, output: 0.4 });
    expect(guess.basis).toBe('prices');
    expect(guess.cost).toBeGreaterThan(0.02);
    expect(guess.cost).toBeLessThan(0.04);
  });

  it('has no cost without prices or history', () => {
    expect(estimateScanCost(1, 1, null, null)).toEqual({ cost: null, basis: null });
  });

  it('sizes a book from its words, or its pages', () => {
    expect(textSizeOfWords(90_000)).toEqual({ chars: 540_000, passages: 60 });
    expect(textSizeOfWords(0).passages).toBe(1);
    expect(knownWords(1_000, 300)).toBe(1_000);
    expect(knownWords(0, 300)).toBe(82_500);
    expect(knownWords(0, null)).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';

import { estimateEndingCost } from './how-it-ends-estimate';
import { CHUNK_CHARS } from './how-it-ends-text';

const none = { summaries: 0, stretches: 0, costMicros: 0 };
const prices = { notes: { input: 0.1, output: 0.4 }, ending: { input: 1, output: 5 } };
const chunks = (count: number) => Array.from({ length: count }, () => 'x'.repeat(CHUNK_CHARS));

describe('estimateEndingCost', () => {
  it("adds up the reading and the writing at the models' prices", () => {
    const cost = estimateEndingCost(chunks(10), prices, none)!;
    // 10 x 9,000 tokens read, 10 x 600 noted, then about 3,900 read and 3,000 written by the dearer model.
    expect(cost).toBeGreaterThan(0.029);
    expect(cost).toBeLessThan(0.033);
    expect(estimateEndingCost(chunks(5), prices, none)).toBeLessThan(cost);
  });

  it('follows what earlier summaries really cost', () => {
    const plain = estimateEndingCost(chunks(10), prices, none)!;
    const guessed = estimateEndingCost([...chunks(9), 'x'.repeat(CHUNK_CHARS / 2)], prices, none)!;
    const twice = { summaries: 1, stretches: 10, costMicros: guessed * 2_000_000 };
    expect(estimateEndingCost(chunks(10), prices, twice)).toBeCloseTo(plain * 2, 5);
    const odd = { ...twice, costMicros: 90_000_000 };
    expect(estimateEndingCost(chunks(10), prices, odd)).toBeCloseTo(plain * 5, 5);
  });

  it('goes by earlier summaries when a price is missing, and gives up without either', () => {
    const history = { summaries: 1, stretches: 10, costMicros: 20_000 };
    expect(estimateEndingCost(chunks(5), { ...prices, ending: null }, history)).toBeCloseTo(0.01, 6);
    expect(estimateEndingCost(chunks(5), { ...prices, notes: null }, none)).toBeNull();
  });
});

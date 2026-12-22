import type { AiModelPrices } from '@bookorbit/types';

import { ENDING_SYSTEM, NOTES_SYSTEM } from './how-it-ends-prompt';
import { CHUNK_CHARS } from './how-it-ends-text';

/** A rough rule for English prose; earlier summaries correct for it once there are any. */
const CHARS_PER_TOKEN = 4;
/** Notes of at most 250 words, and the little thinking a fast model does first. */
const NOTES_REPLY_TOKENS = 600;
/** The notes on one stretch as the last request reads them. */
const NOTES_TOKENS = 350;
/** The summary of about 900 words, and the thinking before it. */
const ENDING_REPLY_TOKENS = 3_000;
/** One odd bill must not make the next estimate useless. */
const MAX_CORRECTION = 5;

/** What earlier summaries by the same model came to, added up. */
export interface EndingCostHistory {
  summaries: number;
  stretches: number;
  costMicros: number;
}

export interface EndingPrices {
  /** The model that reads the stretches. */
  notes: AiModelPrices | null;
  /** The model that writes the summary. */
  ending: AiModelPrices | null;
}

/** What this much reading and writing costs in dollars at list prices. */
function priced(chars: number, stretches: number, summaries: number, notes: AiModelPrices, ending: AiModelPrices): number {
  const read = (chars + stretches * NOTES_SYSTEM.length) / CHARS_PER_TOKEN;
  const gathered = (summaries * ENDING_SYSTEM.length) / CHARS_PER_TOKEN + stretches * NOTES_TOKENS;
  return (
    (read * notes.input + stretches * NOTES_REPLY_TOKENS * notes.output + gathered * ending.input + summaries * ENDING_REPLY_TOKENS * ending.output) /
    1_000_000
  );
}

/**
 * Dollars for reading these stretches and writing the summary, or null when the models' prices are
 * not known and no summary has been written yet. How far earlier summaries were off their own
 * estimate corrects this one.
 */
export function estimateEndingCost(chunks: readonly string[], prices: EndingPrices, history: EndingCostHistory): number | null {
  const { notes, ending } = prices;
  const known = history.summaries > 0 && history.stretches > 0;
  if (!notes || !ending) return known ? ((history.costMicros / history.stretches) * chunks.length) / 1_000_000 : null;
  const chars = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const guess = priced(chars, chunks.length, 1, notes, ending);
  if (!known) return guess;
  // The last stretch of a summary is on average half full.
  const readBefore = (history.stretches - history.summaries / 2) * CHUNK_CHARS;
  const guessedBefore = priced(readBefore, history.stretches, history.summaries, notes, ending);
  if (guessedBefore <= 0) return guess;
  const correction = history.costMicros / 1_000_000 / guessedBefore;
  return guess * Math.min(MAX_CORRECTION, Math.max(1 / MAX_CORRECTION, correction));
}

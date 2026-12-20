import type { AiModelPrices } from '@bookorbit/types';

import { PASSAGE_CHARS } from '../story-guides/pipeline/text-step';
import type { SceneSkipCostHistory } from './scene-skip.repository';
import { SCENE_SKIP_SYSTEM } from './scene-skip-prompt';

/** A rough rule for English prose; the history estimate corrects for it once a scan has finished. */
const CHARS_PER_TOKEN = 4;
/** Most passages have no scenes, so the reply is a few tokens; scenes add a few sentences. */
const REPLY_TOKENS = 120;
/** Words to characters, counting the space. */
const CHARS_PER_WORD = 6;
const WORDS_PER_PAGE = 275;
/** A typical novel, for a book nothing is known about. */
export const FALLBACK_WORDS = 90_000;

export interface SceneSkipCostGuess {
  /** Dollars; null when there is nothing to work it out from. */
  cost: number | null;
  basis: 'history' | 'prices' | null;
}

/** What reading this much text costs: the average of earlier scans on the model when there are any, else its prices. */
export function estimateScanCost(
  chars: number,
  passages: number,
  history: SceneSkipCostHistory | null,
  prices: AiModelPrices | null,
): SceneSkipCostGuess {
  if (history && history.scans > 0 && history.chars > 0) {
    return { cost: ((history.costMicros / history.chars) * chars) / 1_000_000, basis: 'history' };
  }
  if (prices) {
    const inputTokens = (chars + passages * (SCENE_SKIP_SYSTEM.length + 40)) / CHARS_PER_TOKEN;
    const outputTokens = passages * REPLY_TOKENS;
    return { cost: (inputTokens * prices.input + outputTokens * prices.output) / 1_000_000, basis: 'prices' };
  }
  return { cost: null, basis: null };
}

/** The text a book of this many words holds, and the passages it would be read in. */
export function textSizeOfWords(words: number): { chars: number; passages: number } {
  const chars = words * CHARS_PER_WORD;
  return { chars, passages: Math.max(1, Math.ceil(chars / PASSAGE_CHARS)) };
}

/** Words from the cached text, or else from the page count; null when neither is known. */
export function knownWords(words: number, pageCount: number | null): number | null {
  if (words > 0) return words;
  if (pageCount !== null && pageCount > 0) return pageCount * WORDS_PER_PAGE;
  return null;
}

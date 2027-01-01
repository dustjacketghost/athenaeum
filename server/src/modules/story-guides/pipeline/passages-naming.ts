import { nameComparison } from './name-text';
import type { StoryLexicon } from './story-lexicon';
import type { StoryPassage } from './text-step';

const comparable = new WeakMap<StoryPassage, string>();

function comparableText(passage: StoryPassage, canonical: boolean): string {
  let text = comparable.get(passage);
  if (text === undefined) comparable.set(passage, (text = nameComparison(passage.text, canonical)));
  return text;
}

/**
 * Fork: the passages that could name both sides, in order. The review looks for two names in one
 * line, and matching every name against every line of a book of millions of words holds up the whole
 * server. Names that inflect can change in the text, so there every passage is searched.
 */
export function passagesNaming(
  passages: readonly StoryPassage[],
  mine: readonly string[],
  theirs: readonly string[],
  lexicon: Pick<StoryLexicon, 'nameInflection' | 'canonicalNameMatches'>,
): readonly StoryPassage[] {
  if (lexicon.nameInflection) return passages;
  const canonical = !!lexicon.canonicalNameMatches;
  const sides = [mine, theirs].map((names) => names.filter(Boolean).map((name) => nameComparison(name, canonical)));
  return passages.filter((passage) => {
    const text = comparableText(passage, canonical);
    return sides.every((names) => names.some((name) => text.includes(name)));
  });
}

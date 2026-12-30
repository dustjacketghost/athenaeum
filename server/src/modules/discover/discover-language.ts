import { languageSubtagOf } from '@bookorbit/types';

import { discoveryWorkKey } from '../../common/text-match/discovery-work';
import type { Answer } from './discover-ranking';

type Candidate = Answer['candidates'][number];

/**
 * Fork: keeps the books in the language the server asks for. An edition stated in another language is
 * left out. One that states none is kept, unless `strictLanguage` asks for proof; another site
 * stating the language for the same book is proof enough.
 */
export function inLanguage(answers: Answer[], { language, strictLanguage }: { language: string | null; strictLanguage: boolean }): Answer[] {
  if (!language) return answers;
  const keyOf = (item: Candidate) => discoveryWorkKey(item.title ?? '', item.authors?.[0] ?? '');
  const proven = new Set(
    strictLanguage
      ? answers.flatMap(({ candidates }) => candidates.filter((item) => languageSubtagOf(item.language) === language).map((item) => keyOf(item)))
      : [],
  );
  const kept = (item: Candidate) => {
    const stated = languageSubtagOf(item.language);
    return stated ? stated === language : !strictLanguage || proven.has(keyOf(item));
  };
  return answers.map((answer) => ({ ...answer, candidates: answer.candidates.filter(kept) }));
}

import { MetadataProviderKey } from '@bookorbit/types';
import { describe, expect, it } from 'vitest';

import { inLanguage } from './discover-language';
import type { Answer } from './discover-ranking';

function book(title: string, language?: string) {
  return { provider: MetadataProviderKey.AUDIBLE, providerId: title, title, authors: ['Jane Writer'], ...(language ? { language } : {}) };
}

function titles(answers: Answer[]) {
  return answers.map((answer) => answer.candidates.map((item) => item.title));
}

const seed = {} as Answer['seed'];
const answers: Answer[] = [
  { seed, source: 'audible', candidates: [book('One', 'english'), book('Uno', 'spanish'), book('Silent')] },
  { seed, source: 'goodreads', candidates: [book('One'), book('Quiet')] },
];

describe('inLanguage', () => {
  it('leaves out books stated in another language and keeps those that state none', () => {
    expect(titles(inLanguage(answers, { language: 'en', strictLanguage: false }))).toEqual([
      ['One', 'Silent'],
      ['One', 'Quiet'],
    ]);
  });

  it('asks for proof when strict, which another site may give', () => {
    expect(titles(inLanguage(answers, { language: 'en', strictLanguage: true }))).toEqual([['One'], ['One']]);
  });

  it('keeps everything when any language will do', () => {
    expect(inLanguage(answers, { language: null, strictLanguage: false })).toBe(answers);
  });
});

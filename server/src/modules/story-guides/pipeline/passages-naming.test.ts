import { passagesNaming } from './passages-naming';
import { applyReview, reviewGroups } from './review-step';
import { mergeNames } from './merge-step';
import { storyLexicon } from './story-lexicon';
import { syntheticNames, syntheticText } from './step-context.testing';

const english = storyLexicon('en');

describe('passagesNaming', () => {
  const { passages } = syntheticText([
    ['Erin met Ryoka at the inn.', 'Erin slept.'],
    ['Ryoka ran.', 'Ryoka’s friend Erin waved.'],
  ]);
  const ids = (mine: string[], theirs: string[], lexicon = english) => passagesNaming(passages, mine, theirs, lexicon).map((passage) => passage.id);

  it('keeps only the passages that hold a name of each side, in order', () => {
    expect(ids(['Erin'], ['Ryoka'])).toEqual(['c1p1', 'c2p2']);
    expect(ids(['Erin'], ['Nobody'])).toEqual([]);
  });

  it('compares apostrophes as one and ignores empty names', () => {
    expect(ids(["Ryoka's friend"], ['Erin'])).toEqual(['c2p2']);
    expect(ids([''], ['Erin'])).toEqual([]);
  });

  it('matches composed and decomposed accents as one where names are canonical', () => {
    const text = syntheticText([['Rene\u0301 connaît Zoé.']]);
    expect(passagesNaming(text.passages, ['René'], ['Zoe\u0301'], storyLexicon('fr'))).toHaveLength(1);
  });

  it('searches every passage where names inflect', () => {
    expect(ids(['Erin'], ['Nobody'], storyLexicon('hu'))).toEqual(['c1p1', 'c1p2', 'c2p1', 'c2p2']);
  });

  it('still finds the one line, late in the book, that says two names are one person', () => {
    const text = syntheticText([['Jeff drove.'], ['Hope sat.'], ['Nothing happened.'], ['Jeff, known as Hope, confessed.']]);
    const merge = mergeNames(text.passages, syntheticNames(text, { c1p1: [['Jeff']], c2p1: [['Hope']], c4p1: [['Jeff'], ['Hope']] }));
    const review = applyReview(reviewGroups([{ ids: [0, 1], from: 4 }], merge, text), merge, text);
    expect(review.joins).toMatchObject([{ chapter: 4, reveal: true }]);
  });
});

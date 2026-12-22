import { describe, expect, it } from 'vitest';

import { endingUser, notesUser, parseEnding } from './how-it-ends-prompt';

describe('how it ends prompts', () => {
  it('numbers the stretches', () => {
    expect(notesUser('Text.', 2, 5)).toContain('Stretch 2 of 5');
  });

  it('says where a stretch is missing instead of closing the gap', () => {
    expect(endingUser(['A.', null])).toBe('Notes 1 of 2:\nA.\n\nNotes 2 of 2:\n(This stretch is missing.)');
  });
});

describe('parseEnding', () => {
  it('splits paragraphs and drops Markdown', () => {
    expect(parseEnding({ ending: ' **Nick** stays. ', story: ['# One\n\nTwo', '', 3] })).toEqual({ ending: 'Nick stays.', story: ['One', 'Two'] });
  });

  it.each([null, 'text', {}, { ending: 'x' }, { ending: '', story: ['a'] }, { ending: 'x', story: [] }])('turns down %j', (reply) => {
    expect(parseEnding(reply)).toBeNull();
  });
});

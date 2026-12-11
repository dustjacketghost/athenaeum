import { describe, expect, it } from 'vitest';

import { parseScenes, sceneSkipUser } from './scene-skip-prompt';

describe('parseScenes', () => {
  it('reads the scenes and trims their sentences', () => {
    expect(parseScenes({ scenes: [{ first: ' She kissed him. ', last: 'They slept. ' }] })).toEqual([
      { first: 'She kissed him.', last: 'They slept.' },
    ]);
  });

  it('keeps a scene still going as a null last sentence', () => {
    expect(
      parseScenes({
        scenes: [
          { first: 'A.', last: null },
          { first: 'B.', last: '  ' },
        ],
      }),
    ).toEqual([
      { first: 'A.', last: null },
      { first: 'B.', last: null },
    ]);
  });

  it('drops entries without a first sentence', () => {
    expect(parseScenes({ scenes: [{ first: '' }, { last: 'x' }, 'nope', null] })).toEqual([]);
  });

  it('answers null for a reply without a scenes list', () => {
    expect(parseScenes(null)).toBeNull();
    expect(parseScenes('text')).toBeNull();
    expect(parseScenes({ scenes: 'none' })).toBeNull();
  });

  it('wraps the passage', () => {
    expect(sceneSkipUser('Hello')).toBe('<passage>\nHello\n</passage>');
  });
});

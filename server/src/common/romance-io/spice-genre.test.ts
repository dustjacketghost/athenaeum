import { describe, expect, it } from 'vitest';

import { parseSpiceGenre, withoutSpiceGenres } from './spice-genre';

describe('spice genre', () => {
  it('reads whole and decimal levels', () => {
    expect(parseSpiceGenre('Spice: 4/5 - Explicit open door')).toEqual({ level: 4, label: 'Explicit open door' });
    expect(parseSpiceGenre(' spice: 3.5/5 - Open door ')).toEqual({ level: 3.5, label: 'Open door' });
  });

  it('leaves other genres alone', () => {
    expect(parseSpiceGenre('Spice')).toBeNull();
    expect(parseSpiceGenre('Spice: 6/5 - Unknown')).toBeNull();
    expect(parseSpiceGenre('Spice: 5.5/5 - Unknown')).toBeNull();
    expect(withoutSpiceGenres(['Spice Trade', 'Spice: 1/5 - Glimpses and kisses'])).toEqual(['Spice Trade']);
    expect(withoutSpiceGenres(undefined)).toBeUndefined();
  });
});

import { mapAudiobookDbRelease, releasesOf } from './audiobookdb.mapper';
import { sampleBook } from './audiobookdb.fixtures';

describe('mapAudiobookDbRelease', () => {
  it('maps a release with its book into a candidate', () => {
    const book = sampleBook();
    const candidate = mapAudiobookDbRelease(book, releasesOf(book)[0]);

    expect(candidate).toMatchObject({
      provider: 'audiobookdb',
      providerId: 'rl0000000001',
      title: 'The Quiet Orchard',
      subtitle: 'A Novel',
      authors: ['Mara Ellison', 'Theo Grant'],
      narrators: ['Nadia Cole'],
      publisher: 'Harbor Audio',
      publishedDate: '2021-03-09',
      publishedYear: 2021,
      language: 'en',
      genres: ['Literary Fiction', 'Family Life'],
      seriesName: 'Orchard Seasons',
      seriesIndex: '2',
      seriesMemberships: [{ seriesName: 'Orchard Seasons', seriesIndex: '2' }, { seriesName: 'Valley Stories' }],
      coverUrl: 'https://cdn.audiobookdb.org/def456releasecover/large.jpg',
      coverShape: 'square',
      sourceUrl: 'https://audiobookdb.org/releases/rl0000000001',
      mediaKind: 'audiobook',
    });
    expect(candidate?.description).toBe('<p>A <b>quiet</b> story &amp; a long summer.</p><p>Second paragraph.<br>Same paragraph, new line.</p>');
  });

  it('uses the release narrators and the single publisher field', () => {
    const book = sampleBook();
    const candidate = mapAudiobookDbRelease(book, releasesOf(book)[1]);

    expect(candidate?.narrators).toEqual(['Owen Brooks', 'Iris Moon']);
    expect(candidate?.publisher).toBe('Northlight Audio');
    expect(candidate?.language).toBe('de');
    expect(candidate?.coverUrl).toBe('https://cdn.audiobookdb.org/abc123bookcover/large.jpg');
  });

  it('ignores covers from other hosts and survives missing relations', () => {
    const candidate = mapAudiobookDbRelease(
      { id: 'bk1', title: 'Bare', people: null, genres: 'x' as never, coverImage: { url: 'https://evil.example/cover' } },
      { id: 'rl1', people: undefined },
    );

    expect(candidate).toMatchObject({ providerId: 'rl1', title: 'Bare' });
    expect(candidate?.coverUrl).toBeUndefined();
    expect(candidate?.authors).toBeUndefined();
    expect(candidate?.genres).toBeUndefined();
  });

  it('needs a release id and a title', () => {
    expect(mapAudiobookDbRelease({ title: 'No release id' }, {})).toBeNull();
    expect(mapAudiobookDbRelease({ title: '  ' }, { id: 'rl1' })).toBeNull();
  });
});

describe('releasesOf', () => {
  it('drops repeats and releases of another book', () => {
    expect(releasesOf(sampleBook()).map((release) => release.id)).toEqual(['rl0000000001', 'rl0000000002']);
  });
});

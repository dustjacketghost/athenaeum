import { ALL_AUTHOR_METADATA_FIELDS, AuthorAutoEnrichmentWriteMode, AuthorMetadataProviderKey } from '@bookorbit/types';

import { AuthorMetadataPreferenceResolver } from './author-metadata-preference-resolver';

// Fork: preferences saved after every current provider existed, so none is added to them.
const SEEN_ALL = { knownProviders: Object.values(AuthorMetadataProviderKey) };

describe('AuthorMetadataPreferenceResolver', () => {
  const resolver = new AuthorMetadataPreferenceResolver();

  it('defaults every field with a provider order', () => {
    const prefs = resolver.getDefaultPreferences();

    expect(Object.keys(prefs.fields).sort()).toEqual([...ALL_AUTHOR_METADATA_FIELDS].sort());
    expect(prefs.fields.description.providers).toEqual([
      AuthorMetadataProviderKey.GOODREADS,
      AuthorMetadataProviderKey.AUDNEXUS,
      AuthorMetadataProviderKey.HARDCOVER,
      AuthorMetadataProviderKey.WIKIDATA,
    ]);
    expect(prefs.fields.description.mergeStrategy).toBe('fillMissing');
  });

  it('lists Goodreads then Wikidata for fields Audnexus never returns, with Hardcover between them for life dates', () => {
    const prefs = resolver.getDefaultPreferences();

    for (const field of ['website', 'genres', 'influences'] as const) {
      expect(prefs.fields[field].providers).toEqual([AuthorMetadataProviderKey.GOODREADS, AuthorMetadataProviderKey.WIKIDATA]);
    }
    for (const field of ['birthDate', 'deathDate'] as const) {
      expect(prefs.fields[field].providers).toEqual([
        AuthorMetadataProviderKey.GOODREADS,
        AuthorMetadataProviderKey.HARDCOVER,
        AuthorMetadataProviderKey.WIKIDATA,
      ]);
    }
    expect(prefs.fields.penNames.providers).toEqual([AuthorMetadataProviderKey.WIKIDATA]);
  });

  it('keeps a stored provider order and merge strategy', () => {
    const resolved = resolver.resolve({
      ...SEEN_ALL,
      fields: {
        description: { enabled: true, providers: [AuthorMetadataProviderKey.AUDNEXUS], mergeStrategy: 'overwrite' },
      },
    } as never);

    expect(resolved.fields.description).toEqual({
      enabled: true,
      providers: [AuthorMetadataProviderKey.AUDNEXUS],
      mergeStrategy: 'overwrite',
    });
  });

  it('fills fields absent from the stored value with defaults', () => {
    const resolved = resolver.resolve({ fields: {} } as never);

    expect(resolved.fields.genres.providers).toEqual([AuthorMetadataProviderKey.GOODREADS, AuthorMetadataProviderKey.WIKIDATA]);
    expect(resolved.fields.photo.enabled).toBe(true);
  });

  it('drops unknown providers and de-duplicates the order', () => {
    const resolved = resolver.resolve({
      ...SEEN_ALL,
      fields: {
        description: {
          enabled: true,
          providers: ['goodreads', 'librarything', 'goodreads', 'audnexus'],
          mergeStrategy: 'fillMissing',
        },
      },
    } as never);

    expect(resolved.fields.description.providers).toEqual([AuthorMetadataProviderKey.GOODREADS, AuthorMetadataProviderKey.AUDNEXUS]);
  });

  it('preserves an explicitly empty provider list', () => {
    const resolved = resolver.resolve({
      fields: { website: { enabled: true, providers: [], mergeStrategy: 'fillMissing' } },
    } as never);

    expect(resolved.fields.website.providers).toEqual([]);
  });

  it('falls back to defaults for a malformed field entry', () => {
    const resolved = resolver.resolve({ fields: { description: 'nonsense' } } as never);

    expect(resolved.fields.description.providers).toEqual([
      AuthorMetadataProviderKey.GOODREADS,
      AuthorMetadataProviderKey.AUDNEXUS,
      AuthorMetadataProviderKey.HARDCOVER,
      AuthorMetadataProviderKey.WIKIDATA,
    ]);
  });

  it('drops a provider that cannot return the field', () => {
    // Audnexus exposes only asin/name/description/image, so it can never fill
    // Died, Website, Genres or Influences.
    const resolved = resolver.resolve({
      ...SEEN_ALL,
      fields: {
        deathDate: {
          enabled: true,
          providers: [AuthorMetadataProviderKey.AUDNEXUS, AuthorMetadataProviderKey.GOODREADS],
          mergeStrategy: 'fillMissing',
        },
        website: { enabled: true, providers: [AuthorMetadataProviderKey.AUDNEXUS], mergeStrategy: 'fillMissing' },
      },
    } as never);

    expect(resolved.fields.deathDate.providers).toEqual([AuthorMetadataProviderKey.GOODREADS]);
    expect(resolved.fields.website.providers).toEqual([]);
  });

  it('keeps Audnexus on the two fields it does return', () => {
    const resolved = resolver.resolve({
      ...SEEN_ALL,
      fields: {
        description: { enabled: true, providers: [AuthorMetadataProviderKey.AUDNEXUS], mergeStrategy: 'fillMissing' },
        photo: { enabled: true, providers: [AuthorMetadataProviderKey.AUDNEXUS], mergeStrategy: 'fillMissing' },
      },
    } as never);

    expect(resolved.fields.description.providers).toEqual([AuthorMetadataProviderKey.AUDNEXUS]);
    expect(resolved.fields.photo.providers).toEqual([AuthorMetadataProviderKey.AUDNEXUS]);
  });

  it('rejects an unknown merge strategy', () => {
    const resolved = resolver.resolve({
      fields: { description: { enabled: true, providers: [], mergeStrategy: 'clobber' } },
    } as never);

    expect(resolved.fields.description.mergeStrategy).toBe('fillMissing');
  });

  describe('fork: providers added after the preferences were saved', () => {
    it('adds Hardcover and Wikidata to the end of preferences saved before they existed', () => {
      const resolved = resolver.resolve({
        fields: {
          description: {
            enabled: true,
            providers: [AuthorMetadataProviderKey.AUDNEXUS, AuthorMetadataProviderKey.GOODREADS],
            mergeStrategy: 'overwrite',
          },
          birthDate: { enabled: false, providers: [AuthorMetadataProviderKey.GOODREADS], mergeStrategy: 'fillMissing' },
        },
      } as never);

      expect(resolved.fields.description).toEqual({
        enabled: true,
        providers: [
          AuthorMetadataProviderKey.AUDNEXUS,
          AuthorMetadataProviderKey.GOODREADS,
          AuthorMetadataProviderKey.HARDCOVER,
          AuthorMetadataProviderKey.WIKIDATA,
        ],
        mergeStrategy: 'overwrite',
      });
      expect(resolved.fields.birthDate).toEqual({
        enabled: false,
        providers: [AuthorMetadataProviderKey.GOODREADS, AuthorMetadataProviderKey.HARDCOVER, AuthorMetadataProviderKey.WIKIDATA],
        mergeStrategy: 'fillMissing',
      });
    });

    it('adds only Hardcover to preferences saved after Wikidata existed', () => {
      const resolved = resolver.resolve({
        knownProviders: [AuthorMetadataProviderKey.AUDNEXUS, AuthorMetadataProviderKey.GOODREADS, AuthorMetadataProviderKey.WIKIDATA],
        fields: {
          description: {
            enabled: true,
            providers: [AuthorMetadataProviderKey.GOODREADS, AuthorMetadataProviderKey.WIKIDATA],
            mergeStrategy: 'fillMissing',
          },
          website: { enabled: true, providers: [AuthorMetadataProviderKey.GOODREADS], mergeStrategy: 'fillMissing' },
        },
      } as never);

      expect(resolved.fields.description.providers).toEqual([
        AuthorMetadataProviderKey.GOODREADS,
        AuthorMetadataProviderKey.WIKIDATA,
        AuthorMetadataProviderKey.HARDCOVER,
      ]);
      expect(resolved.fields.website.providers).toEqual([AuthorMetadataProviderKey.GOODREADS]);
    });

    it('keeps Wikidata out once the user removed it', () => {
      const resolved = resolver.resolve({
        ...SEEN_ALL,
        fields: { description: { enabled: true, providers: [AuthorMetadataProviderKey.GOODREADS], mergeStrategy: 'fillMissing' } },
      } as never);

      expect(resolved.fields.description.providers).toEqual([AuthorMetadataProviderKey.GOODREADS]);
    });

    it('leaves a field the user emptied empty', () => {
      const resolved = resolver.resolve({
        fields: { website: { enabled: true, providers: [], mergeStrategy: 'fillMissing' } },
      } as never);

      expect(resolved.fields.website.providers).toEqual([]);
    });

    it('lists every provider as known', () => {
      expect(resolver.allProviders()).toEqual(Object.values(AuthorMetadataProviderKey));
    });
  });

  it('maps the legacy write mode onto every field', () => {
    const always = resolver.fromLegacyWriteMode(AuthorAutoEnrichmentWriteMode.ALWAYS_REFETCH);
    const missing = resolver.fromLegacyWriteMode(AuthorAutoEnrichmentWriteMode.MISSING_ONLY);

    for (const field of ALL_AUTHOR_METADATA_FIELDS) {
      expect(always.fields[field].mergeStrategy).toBe('overwriteIfProvided');
      expect(missing.fields[field].mergeStrategy).toBe('fillMissing');
    }
  });
});

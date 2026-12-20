import { Injectable } from '@nestjs/common';
import {
  ALL_AUTHOR_METADATA_FIELDS,
  AuthorAutoEnrichmentWriteMode,
  providerSupportsAuthorField,
  AuthorFieldPreference,
  AuthorMetadataField,
  AuthorMetadataPreferences,
  AuthorMetadataProviderKey,
  MERGE_STRATEGIES,
  MergeStrategy,
} from '@bookorbit/types';

// Goodreads carries the richer biography for literary and academic authors and
// was the only source with a photo for every author sampled, so it leads.
// Audnexus still wins outright for technical and business authors, where
// Goodreads pages are frequently bare, and first-wins ordering falls through to
// it whenever Goodreads has nothing. Fork: Hardcover backs these up when Goodreads is
// unreachable, and Wikidata comes last everywhere, so it only fills what the others could not.
const DESCRIPTION_PROVIDERS: AuthorMetadataProviderKey[] = [
  AuthorMetadataProviderKey.GOODREADS,
  AuthorMetadataProviderKey.AUDNEXUS,
  AuthorMetadataProviderKey.HARDCOVER,
  AuthorMetadataProviderKey.WIKIDATA,
];
const PHOTO_PROVIDERS: AuthorMetadataProviderKey[] = [
  AuthorMetadataProviderKey.GOODREADS,
  AuthorMetadataProviderKey.AUDNEXUS,
  AuthorMetadataProviderKey.HARDCOVER,
  AuthorMetadataProviderKey.WIKIDATA,
];

// Audnexus returns only asin/name/description/image, so it has no say below.
const GOODREADS_THEN_WIKIDATA: AuthorMetadataProviderKey[] = [AuthorMetadataProviderKey.GOODREADS, AuthorMetadataProviderKey.WIKIDATA];
const LIFE_DATE_PROVIDERS: AuthorMetadataProviderKey[] = [
  AuthorMetadataProviderKey.GOODREADS,
  AuthorMetadataProviderKey.HARDCOVER,
  AuthorMetadataProviderKey.WIKIDATA,
];

const FIELD_DEFAULT_PROVIDERS: Record<AuthorMetadataField, AuthorMetadataProviderKey[]> = {
  description: DESCRIPTION_PROVIDERS,
  photo: PHOTO_PROVIDERS,
  birthDate: LIFE_DATE_PROVIDERS,
  deathDate: LIFE_DATE_PROVIDERS,
  website: GOODREADS_THEN_WIKIDATA,
  genres: GOODREADS_THEN_WIKIDATA,
  influences: GOODREADS_THEN_WIKIDATA,
  penNames: [AuthorMetadataProviderKey.WIKIDATA],
};

// Fork: the providers that existed before preferences recorded which ones the user had seen.
const LEGACY_KNOWN_PROVIDERS: AuthorMetadataProviderKey[] = [AuthorMetadataProviderKey.AUDNEXUS, AuthorMetadataProviderKey.GOODREADS];

/** Fork: preferences as stored, with the providers that existed when they were last saved. */
export type StoredAuthorMetadataPreferences = Partial<AuthorMetadataPreferences> & { knownProviders?: unknown };

const DEFAULT_MERGE_STRATEGY: MergeStrategy = 'fillMissing';
const MERGE_STRATEGY_SET = new Set<MergeStrategy>(MERGE_STRATEGIES);
const PROVIDER_KEY_SET = new Set<string>(Object.values(AuthorMetadataProviderKey));

@Injectable()
export class AuthorMetadataPreferenceResolver {
  getDefaultPreferences(): AuthorMetadataPreferences {
    const fields = {} as Record<AuthorMetadataField, AuthorFieldPreference>;
    for (const field of ALL_AUTHOR_METADATA_FIELDS) {
      fields[field] = {
        enabled: true,
        providers: [...FIELD_DEFAULT_PROVIDERS[field]],
        mergeStrategy: DEFAULT_MERGE_STRATEGY,
      };
    }
    return { fields };
  }

  resolve(stored: StoredAuthorMetadataPreferences | null | undefined): AuthorMetadataPreferences {
    const defaults = this.getDefaultPreferences();
    const known = this.knownProviders(stored);
    const fields = {} as Record<AuthorMetadataField, AuthorFieldPreference>;
    for (const field of ALL_AUTHOR_METADATA_FIELDS) {
      const preference = this.normalizeFieldPreference(stored?.fields?.[field], defaults.fields[field], field);
      fields[field] = this.withNewProviders(preference, defaults.fields[field], known);
    }
    return { fields };
  }

  /** Every provider there is now, recorded with saved preferences so a later provider can be told apart. */
  allProviders(): AuthorMetadataProviderKey[] {
    return Object.values(AuthorMetadataProviderKey);
  }

  private knownProviders(stored: StoredAuthorMetadataPreferences | null | undefined): Set<string> {
    const recorded = stored?.knownProviders;
    if (!Array.isArray(recorded)) return new Set(LEGACY_KNOWN_PROVIDERS);
    return new Set(recorded.filter((key): key is string => typeof key === 'string'));
  }

  // Fork: a provider added after the preferences were saved joins the end of each field it fills by
  // default, so it backs up the user's order without reordering it. One the user had seen and
  // removed stays removed, and a field the user emptied stays empty.
  private withNewProviders(preference: AuthorFieldPreference, fallback: AuthorFieldPreference, known: Set<string>): AuthorFieldPreference {
    if (preference.providers.length === 0) return preference;
    const added = fallback.providers.filter((key) => !known.has(key) && !preference.providers.includes(key));
    return added.length > 0 ? { ...preference, providers: [...preference.providers, ...added] } : preference;
  }

  // Seeds every field from the single global write mode that governed author
  // enrichment before preferences became per-field.
  fromLegacyWriteMode(writeMode: AuthorAutoEnrichmentWriteMode): AuthorMetadataPreferences {
    const mergeStrategy: MergeStrategy = writeMode === AuthorAutoEnrichmentWriteMode.ALWAYS_REFETCH ? 'overwriteIfProvided' : 'fillMissing';
    const defaults = this.getDefaultPreferences();
    const fields = {} as Record<AuthorMetadataField, AuthorFieldPreference>;
    for (const field of ALL_AUTHOR_METADATA_FIELDS) {
      fields[field] = { ...defaults.fields[field], mergeStrategy };
    }
    return { fields };
  }

  private normalizeFieldPreference(value: unknown, fallback: AuthorFieldPreference, field: AuthorMetadataField): AuthorFieldPreference {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return { ...fallback, providers: [...fallback.providers] };
    }

    const candidate = value as Partial<AuthorFieldPreference>;
    const enabled = typeof candidate.enabled === 'boolean' ? candidate.enabled : fallback.enabled;
    const mergeStrategy = MERGE_STRATEGY_SET.has(candidate.mergeStrategy as MergeStrategy)
      ? (candidate.mergeStrategy as MergeStrategy)
      : fallback.mergeStrategy;

    // An explicitly empty list means "no provider for this field" and is kept;
    // only a malformed value falls back to the default order. Providers that
    // cannot return this field are dropped either way, so a stored preference
    // never promises data the provider has no way to supply.
    const providers = (
      Array.isArray(candidate.providers)
        ? [...new Set(candidate.providers.filter((key): key is AuthorMetadataProviderKey => typeof key === 'string' && PROVIDER_KEY_SET.has(key)))]
        : [...fallback.providers]
    ).filter((key) => providerSupportsAuthorField(key, field));

    return { enabled, providers, mergeStrategy };
  }
}

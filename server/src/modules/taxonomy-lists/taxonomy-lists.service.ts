import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { TAXONOMY_LISTS_ENABLED_KEY } from '@bookorbit/types';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { AgeGroupsRepository } from '../age-groups/age-groups.repository';
import { AppSettingsService } from '../app-settings/app-settings.service';
import { DEFAULT_TAG_GROUP_WORDS, DEFAULT_TAXONOMY_LISTS as defaultLists } from './default-lists';
import { TaxonomyListsRepository } from './taxonomy-lists.repository';
import {
  resolveTaxonomy,
  taxonomyKey,
  type TaxonomyResolution,
  type TaxonomySnapshot,
  type TranslationAction,
  type WaitingWord,
} from './taxonomy-resolver';

/** Scans and metadata refreshes resolve thousands of books, so the lists are read once per window. */
const CACHE_TTL_MS = 30_000;
/** Set once the starting tag groups have been filled in, so groups someone clears stay cleared. */
const TAG_GROUPS_FILLED_KEY = 'taxonomy_tag_groups_filled';

/** Lower-cased tag name to its starting group. */
function defaultTagGroups(): Map<string, string> {
  const map = new Map<string, string>();
  for (const [group, words] of Object.entries(DEFAULT_TAG_GROUP_WORDS)) for (const word of words) map.set(word.toLowerCase(), group);
  return map;
}

type Executor = Parameters<TaxonomyListsRepository['recordWaiting']>[2];

function errorFields(error: unknown): string {
  return `errorClass=${error instanceof Error ? error.name : 'Error'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}"`;
}

/**
 * Fork. Applies the approved genre and tag lists to words arriving from files, providers and the
 * Book Dock. Only automatic writes come through here: a person editing a book is offered list words
 * by the pickers instead.
 */
@Injectable()
export class TaxonomyListsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(TaxonomyListsService.name);
  private enabledCache: { value: boolean; at: number } | null = null;
  private snapshotCache: { value: TaxonomySnapshot; tagGroups: Record<string, string>; at: number } | null = null;

  constructor(
    private readonly repository: TaxonomyListsRepository,
    private readonly ageGroups: AgeGroupsRepository,
    private readonly appSettings: AppSettingsService,
  ) {}

  /** Fills the lists on a server that has none yet, with the owner's approved starting lists. */
  async onApplicationBootstrap(): Promise<void> {
    try {
      if (await this.repository.isEmpty()) {
        const groups = defaultTagGroups();
        const words = [
          ...defaultLists.genres.map((name) => ({ name, kind: 'genre' })),
          ...defaultLists.tags.map((name) => ({ name, kind: 'tag', group: groups.get(name.toLowerCase()) ?? null })),
        ];
        await this.repository.seed(words, defaultLists.translations);
        this.logger.log(`[taxonomy_lists.seed] [end] words=${words.length} translations=${defaultLists.translations.length} - starting lists added`);
      }
    } catch (error) {
      this.logger.warn(`[taxonomy_lists.seed] [fail] ${errorFields(error)} - starting lists not added`);
    }
    await this.fillStartingTagGroups();
  }

  /** Servers seeded before tags had groups get the starting groups once. */
  private async fillStartingTagGroups(): Promise<void> {
    const started = Date.now();
    try {
      const values = await this.appSettings.getValues([TAG_GROUPS_FILLED_KEY]);
      if (values.get(TAG_GROUPS_FILLED_KEY) === 'true') return;
      const filled = await this.repository.fillTagGroups(defaultTagGroups());
      await this.appSettings.setValue(TAG_GROUPS_FILLED_KEY, 'true');
      this.invalidate();
      this.logger.log(`[taxonomy_lists.fill_tag_groups] [end] durationMs=${Date.now() - started} filled=${filled} - starting tag groups filled in`);
    } catch (error) {
      this.logger.warn(
        `[taxonomy_lists.fill_tag_groups] [fail] durationMs=${Date.now() - started} ${errorFields(error)} - starting tag groups not filled in`,
      );
    }
  }

  async isEnabled(): Promise<boolean> {
    if (this.enabledCache && Date.now() - this.enabledCache.at < CACHE_TTL_MS) return this.enabledCache.value;
    const values = await this.appSettings.getValues([TAXONOMY_LISTS_ENABLED_KEY]);
    const value = values.get(TAXONOMY_LISTS_ENABLED_KEY) === 'true';
    this.enabledCache = { value, at: Date.now() };
    return value;
  }

  async setEnabled(enabled: boolean): Promise<void> {
    await this.appSettings.setValue(TAXONOMY_LISTS_ENABLED_KEY, String(enabled));
    this.enabledCache = null;
  }

  /** Forgets the cached lists after an edit, so the next book uses the new ones. */
  invalidate(): void {
    this.snapshotCache = null;
  }

  async snapshot(): Promise<TaxonomySnapshot> {
    return (await this.cached()).value;
  }

  /** Each grouped tag's heading in the pickers, by tag name. */
  async tagGroups(): Promise<Record<string, string>> {
    return (await this.cached()).tagGroups;
  }

  private async cached(): Promise<{ value: TaxonomySnapshot; tagGroups: Record<string, string> }> {
    if (this.snapshotCache && Date.now() - this.snapshotCache.at < CACHE_TTL_MS) return this.snapshotCache;
    const [words, translations, groups] = await Promise.all([this.repository.words(), this.repository.translations(), this.ageGroups.list()]);
    const value: TaxonomySnapshot = {
      genres: new Map(words.filter((word) => word.kind === 'genre').map((word) => [taxonomyKey(word.name), word.name])),
      tags: new Map(words.filter((word) => word.kind === 'tag').map((word) => [taxonomyKey(word.name), word.name])),
      ageGroups: new Map(groups.map((group) => [taxonomyKey(group.name), group.id])),
      translations: new Map(translations.map((row) => [taxonomyKey(row.word), { action: row.action as TranslationAction, targets: row.targets }])),
    };
    const tagGroups: Record<string, string> = Object.create(null) as Record<string, string>;
    for (const word of words) if (word.kind === 'tag' && word.group) tagGroups[word.name] = word.group;
    this.snapshotCache = { value, tagGroups, at: Date.now() };
    return this.snapshotCache;
  }

  /** Where a book's incoming words belong. Null while the lists are off. */
  async resolve(words: readonly string[]): Promise<TaxonomyResolution | null> {
    if (!(await this.isEnabled())) return null;
    return resolveTaxonomy(words, await this.snapshot());
  }

  /**
   * Sorts many books' words against one read of the lists, for a stream that cannot wait on each
   * one. Null while the lists are off.
   */
  async sorter(): Promise<((words: readonly string[]) => TaxonomyResolution) | null> {
    if (!(await this.isEnabled())) return null;
    const lists = await this.snapshot();
    return (words) => resolveTaxonomy(words, lists);
  }

  async recordWaiting(bookId: number, words: readonly WaitingWord[], executor?: Executor): Promise<void> {
    await this.repository.recordWaiting(bookId, words, executor);
  }

  /** Gives the book the age group its words named, unless it already has one. */
  async assignAgeGroupIfUnset(bookId: number, ageGroupId: number): Promise<boolean> {
    const assigned = await this.ageGroups.assignIfUnset([bookId], ageGroupId);
    return assigned.length > 0;
  }
}

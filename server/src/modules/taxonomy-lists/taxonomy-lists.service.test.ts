import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_TAG_GROUPS } from '@bookorbit/types';

import { DEFAULT_TAG_GROUP_WORDS, DEFAULT_TAXONOMY_LISTS } from './default-lists';
import { TaxonomyListsService } from './taxonomy-lists.service';

function makeService(options: { empty?: boolean; filled?: boolean } = {}) {
  const repository = {
    isEmpty: vi.fn().mockResolvedValue(options.empty ?? false),
    seed: vi.fn().mockResolvedValue(undefined),
    fillTagGroups: vi.fn().mockResolvedValue(3),
    words: vi.fn().mockResolvedValue([
      { id: 1, name: 'Fantasy', kind: 'genre', group: null },
      { id: 2, name: 'Witches', kind: 'tag', group: 'Creatures & magic' },
      { id: 3, name: 'Cottagecore', kind: 'tag', group: null },
    ]),
    translations: vi.fn().mockResolvedValue([]),
  };
  const ageGroups = { list: vi.fn().mockResolvedValue([]) };
  const appSettings = {
    getValues: vi.fn().mockResolvedValue(new Map(options.filled ? [['taxonomy_tag_groups_filled', 'true']] : [])),
    setValue: vi.fn().mockResolvedValue(undefined),
  };
  const service = new TaxonomyListsService(repository as never, ageGroups as never, appSettings as never);
  return { service, repository, appSettings };
}

describe('TaxonomyListsService', () => {
  it('files every starting tag under one of the known groups', () => {
    const tags = new Set(DEFAULT_TAXONOMY_LISTS.tags);
    const grouped = Object.values(DEFAULT_TAG_GROUP_WORDS).flat();
    expect(Object.keys(DEFAULT_TAG_GROUP_WORDS)).toEqual([...DEFAULT_TAG_GROUPS]);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(grouped.filter((word) => !tags.has(word))).toEqual([]);
    expect(DEFAULT_TAXONOMY_LISTS.tags.filter((word) => !grouped.includes(word))).toEqual([]);
  });

  it('seeds an empty server with grouped tags', async () => {
    const { service, repository } = makeService({ empty: true });
    await service.onApplicationBootstrap();
    const words = repository.seed.mock.calls[0]![0] as { name: string; kind: string; group?: string | null }[];
    expect(words.find((word) => word.name === 'Slow Burn')).toEqual({ name: 'Slow Burn', kind: 'tag', group: 'Romance tropes' });
    expect(words.find((word) => word.name === 'Fantasy')).toEqual({ name: 'Fantasy', kind: 'genre' });
  });

  it('fills in the starting groups once, then leaves them to the owner', async () => {
    const { service, repository, appSettings } = makeService();
    await service.onApplicationBootstrap();
    expect(repository.seed).not.toHaveBeenCalled();
    const groups = repository.fillTagGroups.mock.calls[0]![0] as Map<string, string>;
    expect(groups.get('found family')).toBe('Themes');
    expect(appSettings.setValue).toHaveBeenCalledWith('taxonomy_tag_groups_filled', 'true');

    const again = makeService({ filled: true });
    await again.service.onApplicationBootstrap();
    expect(again.repository.fillTagGroups).not.toHaveBeenCalled();
  });

  it('gives the pickers each grouped tag heading', async () => {
    const { service } = makeService();
    await expect(service.tagGroups()).resolves.toEqual({ Witches: 'Creatures & magic' });
  });
});

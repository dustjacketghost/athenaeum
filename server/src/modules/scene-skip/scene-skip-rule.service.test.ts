import { SCENE_SKIP_RULE_KEY } from '@bookorbit/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppSettingsService } from '../app-settings/app-settings.service';
import { SceneSkipRuleService, meetsRule, normalizeRuleWords } from './scene-skip-rule.service';
import type { SceneSkipRepository } from './scene-skip.repository';

const rule = { limited: true, ageGroupIds: [2, 3], includeNoAgeGroup: false, words: ['Romance'] };

describe('meetsRule', () => {
  const facts = { bookId: 1, explicit: false, ageGroupId: 2, wordMatch: true };

  it('needs a listed age group and a matching genre or tag', () => {
    expect(meetsRule(rule, facts)).toBe(true);
    expect(meetsRule(rule, { ...facts, wordMatch: false })).toBe(false);
    expect(meetsRule(rule, { ...facts, ageGroupId: 1 })).toBe(false);
  });

  it('leaves out books with no age group unless the rule takes them', () => {
    expect(meetsRule(rule, { ...facts, ageGroupId: null })).toBe(false);
    expect(meetsRule({ ...rule, includeNoAgeGroup: true }, { ...facts, ageGroupId: null })).toBe(true);
  });

  it('always takes books marked explicit, and every book when the rule is off', () => {
    expect(meetsRule(rule, { ...facts, ageGroupId: 1, wordMatch: false, explicit: true })).toBe(true);
    expect(meetsRule({ ...rule, limited: false }, undefined)).toBe(true);
    expect(meetsRule(rule, undefined)).toBe(false);
  });
});

describe('normalizeRuleWords', () => {
  it('trims, drops blanks and keeps the first of each word in any case', () => {
    expect(normalizeRuleWords(['  Dark   Romance ', '', 'romance', 'Romance', 'Smut'])).toEqual(['Dark Romance', 'romance', 'Smut']);
  });
});

describe('SceneSkipRuleService', () => {
  const settings = { getValue: vi.fn(), setValue: vi.fn() };
  const repository = { ageGroupIdsNamed: vi.fn(), ruleFacts: vi.fn() };
  const service = new SceneSkipRuleService(settings as unknown as AppSettingsService, repository as unknown as SceneSkipRepository);

  beforeEach(() => {
    vi.resetAllMocks();
    repository.ageGroupIdsNamed.mockResolvedValue([2, 3, 4]);
  });

  it('starts with young adult, new adult and adult romance-like books', async () => {
    settings.getValue.mockResolvedValue(null);
    const current = await service.get();
    expect(repository.ageGroupIdsNamed).toHaveBeenCalledWith(['Young Adult', 'New Adult', 'Adult']);
    expect(current).toMatchObject({ limited: true, ageGroupIds: [2, 3, 4], includeNoAgeGroup: false });
    expect(current.words).toContain('Romance');
  });

  it('reads a saved rule, and falls back to the default when it cannot', async () => {
    settings.getValue.mockResolvedValue(JSON.stringify({ limited: false, ageGroupIds: [5, 'x'], includeNoAgeGroup: true, words: ['Smut', 3] }));
    await expect(service.get()).resolves.toEqual({ limited: false, ageGroupIds: [5], includeNoAgeGroup: true, words: ['Smut'] });
    settings.getValue.mockResolvedValue('{not json');
    await expect(service.get()).resolves.toMatchObject({ ageGroupIds: [2, 3, 4] });
  });

  it('saves a tidied rule', async () => {
    await expect(service.save({ ...rule, ageGroupIds: [2, 2], words: [' Romance ', 'romance'] })).resolves.toEqual({
      ...rule,
      ageGroupIds: [2],
      words: ['Romance'],
    });
    expect(settings.setValue).toHaveBeenCalledWith(SCENE_SKIP_RULE_KEY, JSON.stringify({ ...rule, ageGroupIds: [2], words: ['Romance'] }));
  });

  it('checks books against the rule in batches', async () => {
    settings.getValue.mockResolvedValue(JSON.stringify(rule));
    repository.ruleFacts.mockResolvedValue([
      { bookId: 1, explicit: false, ageGroupId: 2, wordMatch: true },
      { bookId: 2, explicit: false, ageGroupId: 9, wordMatch: true },
    ]);
    await expect(service.matching([1, 2])).resolves.toEqual(new Set([1]));
    expect(repository.ruleFacts).toHaveBeenCalledWith([1, 2], ['Romance']);
    await expect(service.matches(2)).resolves.toBe(false);
    await expect(service.matching([1, 2], { ...rule, limited: false })).resolves.toEqual(new Set([1, 2]));
  });
});

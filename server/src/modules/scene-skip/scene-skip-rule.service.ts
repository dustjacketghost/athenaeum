import { Injectable, Logger } from '@nestjs/common';
import { DEFAULT_SCENE_SKIP_AGE_GROUPS, DEFAULT_SCENE_SKIP_WORDS, SCENE_SKIP_RULE_KEY, type SceneSkipRule } from '@bookorbit/types';

import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { AppSettingsService } from '../app-settings/app-settings.service';
import { SceneSkipRepository, type SceneSkipRuleFacts } from './scene-skip.repository';

/** Books checked against the rule in one query. */
const RULE_BATCH = 1_000;

export function normalizeRuleWords(words: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of words) {
    const word = raw.replace(/\s+/g, ' ').trim();
    if (!word || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    result.push(word);
  }
  return result;
}

/** Whether a book's facts meet the rule. Books marked explicit always do. */
export function meetsRule(rule: SceneSkipRule, facts: SceneSkipRuleFacts | undefined): boolean {
  if (!rule.limited) return true;
  if (!facts) return false;
  if (facts.explicit) return true;
  const ageOk = facts.ageGroupId === null ? rule.includeNoAgeGroup : rule.ageGroupIds.includes(facts.ageGroupId);
  return ageOk && facts.wordMatch;
}

function decodeRule(raw: string): SceneSkipRule | null {
  try {
    const value = JSON.parse(raw) as Partial<SceneSkipRule>;
    if (typeof value !== 'object' || value === null) return null;
    return {
      limited: value.limited !== false,
      ageGroupIds: Array.isArray(value.ageGroupIds) ? value.ageGroupIds.filter((id): id is number => Number.isInteger(id)) : [],
      includeNoAgeGroup: value.includeNoAgeGroup === true,
      words: Array.isArray(value.words) ? normalizeRuleWords(value.words.filter((word): word is string => typeof word === 'string')) : [],
    };
  } catch {
    return null;
  }
}

/**
 * Fork. Which books scene skip may scan on its own, so the app does not pay to scan books that
 * cannot have sex scenes. Kept in app settings; a server with none saved uses the default.
 */
@Injectable()
export class SceneSkipRuleService {
  private readonly logger = new Logger(SceneSkipRuleService.name);

  constructor(
    private readonly appSettings: AppSettingsService,
    private readonly repository: SceneSkipRepository,
  ) {}

  async get(): Promise<SceneSkipRule> {
    const raw = await this.appSettings.getValue(SCENE_SKIP_RULE_KEY);
    const saved = raw === null ? null : decodeRule(raw);
    if (saved) return saved;
    if (raw !== null) this.logger.warn(`[scene_skip.rule] [fail] error="${sanitizeLogValue('saved rule unreadable')}" - default rule used`);
    return {
      limited: true,
      ageGroupIds: await this.repository.ageGroupIdsNamed(DEFAULT_SCENE_SKIP_AGE_GROUPS),
      includeNoAgeGroup: false,
      words: [...DEFAULT_SCENE_SKIP_WORDS],
    };
  }

  async save(rule: SceneSkipRule): Promise<SceneSkipRule> {
    const clean: SceneSkipRule = {
      limited: rule.limited,
      ageGroupIds: [...new Set(rule.ageGroupIds)],
      includeNoAgeGroup: rule.includeNoAgeGroup,
      words: normalizeRuleWords(rule.words),
    };
    await this.appSettings.setValue(SCENE_SKIP_RULE_KEY, JSON.stringify(clean));
    this.logger.log(
      `[scene_skip.rule] [end] limited=${clean.limited} ageGroups=${clean.ageGroupIds.length} noAgeGroup=${clean.includeNoAgeGroup} words=${clean.words.length} - scan rule saved`,
    );
    return clean;
  }

  /** The books, of these, that meet the rule. */
  async matching(bookIds: readonly number[], rule?: SceneSkipRule): Promise<Set<number>> {
    const current = rule ?? (await this.get());
    if (!current.limited) return new Set(bookIds);
    const result = new Set<number>();
    for (let at = 0; at < bookIds.length; at += RULE_BATCH) {
      const facts = await this.repository.ruleFacts(bookIds.slice(at, at + RULE_BATCH), current.words);
      for (const fact of facts) if (meetsRule(current, fact)) result.add(fact.bookId);
    }
    return result;
  }

  async matches(bookId: number): Promise<boolean> {
    return (await this.matching([bookId])).has(bookId);
  }
}

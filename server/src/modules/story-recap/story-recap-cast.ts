import {
  storyGuideTieType,
  type StoryCastMember,
  type StoryCastTie,
  type StoryGuideEntity,
  type StoryGuidePayloadV1,
  type StoryGuideAnchor,
  type StoryGuideLine,
  type StoryGuideTie,
} from '@bookorbit/types';

import { finalNote } from './story-recap-prompt';

/** People a recap might name; a recap names far fewer, but side characters still turn up. */
export const STORY_CAST_MAX_CHARACTERS = 30;
export const STORY_CAST_MAX_GROUPS = 8;
export const STORY_CAST_MAX_TIES = 6;

/** Reading order of anchors: by section, then offset, with a section's end after all of it. */
function compareAnchors(a: StoryGuideAnchor, b: StoryGuideAnchor): number {
  if (a.s !== b.s) return a.s - b.s;
  const aEnd = 'end' in a;
  const bEnd = 'end' in b;
  if (aEnd || bEnd) return Number(aEnd) - Number(bEnd);
  return a.o - b.o;
}

/** The entity's lines with its joins' ones, in reading order. */
function allLines(entity: StoryGuideEntity, field: 'lines' | 'profiles'): StoryGuideLine[] {
  return [...(entity[field] ?? []), ...entity.joins.flatMap((join) => join[field] ?? [])].sort((a, b) => compareAnchors(a.through, b.through));
}

interface RankedTie {
  tie: StoryCastTie;
  otherRank: number;
  count: number;
}

interface Merged {
  entity: StoryGuideEntity;
  names: string[];
  weight: number;
}

/** Each entity with its joins folded in, since a recap tells the whole book. */
function mergedEntities(entities: readonly StoryGuideEntity[]): { merged: Map<string, Merged>; owner: Map<string, string> } {
  const merged = new Map<string, Merged>();
  const owner = new Map<string, string>();
  for (const entity of entities) {
    const lines = allLines(entity, 'lines');
    const profiles = allLines(entity, 'profiles');
    const names = [...entity.names, ...entity.joins.flatMap((join) => join.names)].map((name) => name.text);
    owner.set(entity.key, entity.key);
    for (const join of entity.joins) owner.set(join.key, entity.key);
    merged.set(entity.key, {
      entity,
      names: [...new Set([entity.name, ...entity.joins.map((join) => join.name), ...names])],
      weight: lines.length + profiles.length,
    });
  }
  return { merged, owner };
}

function addTieWeights(ties: readonly StoryGuideTie[], merged: Map<string, Merged>, owner: Map<string, string>) {
  for (const tie of ties) {
    const a = merged.get(owner.get(tie.a) ?? tie.a);
    const b = merged.get(owner.get(tie.b) ?? tie.b);
    if (!a || !b || a === b) continue;
    a.weight += tie.count * 2;
    b.weight += tie.count * 2;
  }
}

function ranked(merged: Iterable<Merged>, kind: StoryGuideEntity['kind'], limit: number): Merged[] {
  return [...merged]
    .filter((item) => item.entity.kind === kind)
    .map((item, order) => ({ item, order }))
    .sort((x, y) => y.item.weight - x.item.weight || x.order - y.order)
    .slice(0, limit)
    .map(({ item }) => item);
}

/**
 * The people and groups of a finished book, as its guide leaves them, for tappable names in recaps.
 * Each member's ties put the book's most central characters first, so a crowded cast still shows
 * the ties that matter.
 */
export function storyCast(guide: Pick<StoryGuidePayloadV1, 'entities' | 'ties'>): StoryCastMember[] {
  const { merged, owner } = mergedEntities(guide.entities);
  addTieWeights(guide.ties, merged, owner);
  const members = [...ranked(merged.values(), 'character', STORY_CAST_MAX_CHARACTERS), ...ranked(merged.values(), 'group', STORY_CAST_MAX_GROUPS)];
  const rank = new Map(ranked(merged.values(), 'character', Number.MAX_SAFE_INTEGER).map((item, i) => [item.entity.key, i]));
  const included = new Set(members.map((item) => item.entity.key));

  const ties = new Map<string, Map<string, RankedTie>>();
  for (const tie of guide.ties) {
    const aKey = owner.get(tie.a) ?? tie.a;
    const bKey = owner.get(tie.b) ?? tie.b;
    const a = merged.get(aKey);
    const b = merged.get(bKey);
    if (!a || !b || a === b) continue;
    const info = storyGuideTieType(tie.type);
    const common = { type: tie.type, symmetric: info?.symmetric ?? false, group: info?.group ?? null, label: tie.label };
    const sides: [string, Merged, boolean][] = [
      [aKey, b, true],
      [bKey, a, false],
    ];
    for (const [key, other, outgoing] of sides) {
      if (!included.has(key)) continue;
      const list = ties.get(key) ?? new Map<string, RankedTie>();
      // A tie to an entity and another to one of its joins are the same tie once the join is folded in.
      const id = `${tie.type}|${outgoing || common.symmetric ? 'out' : 'in'}|${other.entity.key}`;
      const known = list.get(id);
      if (known) known.count += tie.count;
      else
        list.set(id, {
          tie: { ...common, outgoing, otherName: other.entity.name },
          otherRank: rank.get(other.entity.key) ?? Number.MAX_SAFE_INTEGER,
          count: tie.count,
        });
      ties.set(key, list);
    }
  }

  return members.map((item) => {
    const memberTies = [...(ties.get(item.entity.key)?.values() ?? [])]
      .sort((x, y) => x.otherRank - y.otherRank || y.count - x.count)
      .slice(0, STORY_CAST_MAX_TIES)
      .map(({ tie }) => tie);
    return {
      name: item.entity.name,
      kind: item.entity.kind,
      aliases: item.names.filter((name) => name !== item.entity.name),
      note: finalNote({ lines: allLines(item.entity, 'lines'), profiles: allLines(item.entity, 'profiles') }),
      ties: memberTies,
    };
  });
}

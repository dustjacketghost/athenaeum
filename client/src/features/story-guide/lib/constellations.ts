import {
  STORY_GUIDE_TIE_GROUPS,
  storyGuideTieType,
  type StoryGuideAnchor,
  type StoryGuideEntity,
  type StoryGuideEntityKind,
  type StoryGuideJoin,
  type StoryGuideLine,
  type StoryGuideName,
  type StoryGuidePayloadV1,
  type StoryGuideTieGroup,
} from '@bookorbit/types'

/** How far the reader has got: the spine index of the last section they finished, or the whole book. */
export type StoryProgress = number | 'all'

export interface ChapterOption {
  s: number
  title: string | null
  /** 1-based, among the options, for "Part 3" when a section has no title. */
  number: number
}

export interface Connection {
  key: string
  otherKey: string
  otherName: string
  type: string
  group: StoryGuideTieGroup | null
  /** This entity is the tie's `a`, so the tie reads "<label> <other>". */
  outgoing: boolean
  symmetric: boolean
  /** The guide's English label, for a type this client does not know. */
  label: string
  count: number
}

export interface EntityView {
  key: string
  name: string
  kind: StoryGuideEntityKind
  /** Other names the reader has met, the shown one left out. */
  aliases: string[]
  /** What the reader knows of them so far: the newest profile, else the newest identity line. */
  note: string | null
  lines: string[]
  connections: Connection[]
  /** Where they first appear, for reading order. */
  firstAt: number
  weight: number
}

export interface ConstellationView {
  characters: EntityView[]
  /** Places, groups, objects and the rest, by kind, in reading order. */
  others: { kind: StoryGuideEntityKind; entities: EntityView[] }[]
  chapters: { key: string; title: string | null; number: number; text: string }[]
}

function anchorSection(anchor: StoryGuideAnchor): number {
  return anchor.s
}

function seen(anchor: StoryGuideAnchor, upTo: StoryProgress): boolean {
  return upTo === 'all' || anchorSection(anchor) <= upTo
}

/** Sections a reader can say they finished: titled ones, and any a chapter summary ends on. */
export function chapterOptions(guide: Pick<StoryGuidePayloadV1, 'sections' | 'summaries'>): ChapterOption[] {
  const summarized = new Set((guide.summaries ?? []).map((line) => line.through.s))
  return guide.sections
    .filter((section) => section.title !== null || summarized.has(section.s))
    .map((section, i) => ({ s: section.s, title: section.title, number: i + 1 }))
}

function visibleLines(lines: readonly StoryGuideLine[] | undefined, upTo: StoryProgress): string[] {
  return (lines ?? []).filter((line) => seen(line.through, upTo)).map((line) => line.text)
}

function firstSeen(names: readonly StoryGuideName[]): number {
  return names.reduce((min, name) => Math.min(min, anchorSection(name.at)), Number.POSITIVE_INFINITY)
}

/** The name to show: the guide's own when the reader has met it, else the first one they met. */
function shownName(name: string, names: readonly StoryGuideName[], upTo: StoryProgress): string {
  const met = names.filter((candidate) => seen(candidate.at, upTo))
  if (met.length === 0 || met.some((candidate) => candidate.text === name)) return name
  return [...met].sort((a, b) => anchorSection(a.at) - anchorSection(b.at))[0]!.text
}

interface Draft {
  key: string
  name: string
  kind: StoryGuideEntityKind
  names: StoryGuideName[]
  lines: StoryGuideLine[]
  profiles: StoryGuideLine[]
}

/**
 * The entities the reader has met by `upTo`. A join merged into an entity later in the book is still
 * its own entry before then, as the guide says, so a disguise is not given away early.
 */
function drafts(entities: readonly StoryGuideEntity[], upTo: StoryProgress): { list: Draft[]; owner: Map<string, string> } {
  const list: Draft[] = []
  const owner = new Map<string, string>()
  for (const entity of entities) {
    const draft: Draft = {
      key: entity.key,
      name: entity.name,
      kind: entity.kind,
      names: [...entity.names],
      lines: [...entity.lines],
      profiles: [...(entity.profiles ?? [])],
    }
    owner.set(entity.key, entity.key)
    for (const join of entity.joins) {
      if (seen(join.at, upTo)) {
        mergeJoin(draft, join)
        owner.set(join.key, entity.key)
      } else {
        list.push({
          key: join.key,
          name: join.name,
          kind: entity.kind,
          names: [...join.names],
          lines: [...join.lines],
          profiles: [...(join.profiles ?? [])],
        })
        owner.set(join.key, join.key)
      }
    }
    list.push(draft)
  }
  return { list, owner }
}

function mergeJoin(draft: Draft, join: StoryGuideJoin) {
  draft.names.push(...join.names)
  draft.lines.push(...join.lines)
  draft.profiles.push(...(join.profiles ?? []))
}

const TIE_GROUP_ORDER = new Map(STORY_GUIDE_TIE_GROUPS.map((entry, i) => [entry.group, i]))

/** What the reader knows of the book's people, places and chapters up to `upTo`, and nothing past it. */
export function constellationAt(
  guide: Pick<StoryGuidePayloadV1, 'sections' | 'entities' | 'ties' | 'summaries'>,
  upTo: StoryProgress,
): ConstellationView {
  const { list, owner } = drafts(guide.entities, upTo)
  const views = new Map<string, EntityView>()
  for (const draft of list) {
    const firstAt = firstSeen(draft.names)
    const met = Number.isFinite(firstAt) ? upTo === 'all' || firstAt <= upTo : visibleLines(draft.lines, upTo).length > 0
    if (!met) continue
    const name = shownName(draft.name, draft.names, upTo)
    const aliases = [...new Set(draft.names.filter((candidate) => seen(candidate.at, upTo)).map((candidate) => candidate.text))].filter(
      (text) => text !== name,
    )
    const lines = visibleLines(draft.lines, upTo)
    const profiles = visibleLines(draft.profiles, upTo)
    views.set(draft.key, {
      key: draft.key,
      name,
      kind: draft.kind,
      aliases,
      note: profiles.at(-1) ?? lines.at(-1) ?? null,
      lines,
      connections: [],
      firstAt: Number.isFinite(firstAt) ? firstAt : 0,
      weight: lines.length + profiles.length,
    })
  }

  for (const tie of guide.ties) {
    if (!seen(tie.at, upTo)) continue
    const a = views.get(owner.get(tie.a) ?? tie.a)
    const b = views.get(owner.get(tie.b) ?? tie.b)
    if (!a || !b || a === b) continue
    const info = storyGuideTieType(tie.type)
    const common = { type: tie.type, group: info?.group ?? null, symmetric: info?.symmetric ?? false, label: tie.label, count: tie.count }
    a.connections.push({ key: `${tie.key}>`, otherKey: b.key, otherName: b.name, outgoing: true, ...common })
    b.connections.push({ key: `${tie.key}<`, otherKey: a.key, otherName: a.name, outgoing: false, ...common })
    a.weight += tie.count * 2
    b.weight += tie.count * 2
  }

  for (const view of views.values()) {
    view.connections.sort(
      (x, y) =>
        (TIE_GROUP_ORDER.get(x.group!) ?? 99) - (TIE_GROUP_ORDER.get(y.group!) ?? 99) || y.count - x.count || x.otherName.localeCompare(y.otherName),
    )
  }

  const all = [...views.values()]
  const characters = all.filter((view) => view.kind === 'character').sort((x, y) => y.weight - x.weight || x.firstAt - y.firstAt)
  const kinds = [...new Set(all.filter((view) => view.kind !== 'character').map((view) => view.kind))]
  const others = kinds.map((kind) => ({ kind, entities: all.filter((view) => view.kind === kind).sort((x, y) => x.firstAt - y.firstAt) }))

  const titles = new Map(guide.sections.map((section) => [section.s, section.title]))
  const chapters = (guide.summaries ?? [])
    .map((line, i) => ({ line, i }))
    .filter(({ line }) => seen(line.through, upTo) && line.text.trim().length > 0)
    .map(({ line, i }, n) => ({ key: `${line.through.s}-${i}`, title: titles.get(line.through.s) ?? null, number: n + 1, text: line.text.trim() }))

  return { characters, others, chapters }
}

/** Searches names and other names, ignoring case and accents. */
export function matchesName(view: Pick<EntityView, 'name' | 'aliases'>, query: string): boolean {
  const fold = (text: string) =>
    text
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
  const wanted = fold(query.trim())
  if (!wanted) return true
  return [view.name, ...view.aliases].some((name) => fold(name).includes(wanted))
}

export interface MapNode {
  key: string
  name: string
  x: number
  y: number
  r: number
}

export interface MapEdge {
  key: string
  from: string
  to: string
  weight: number
}

/**
 * A small force layout for the most connected characters, the same every time for the same
 * input: they start evenly on a circle in weight order and settle from there.
 */
export function constellationMap(
  characters: readonly EntityView[],
  size = { width: 640, height: 420 },
  limit = 16,
): { nodes: MapNode[]; edges: MapEdge[] } {
  const picked = characters.filter((view) => view.connections.length > 0).slice(0, limit)
  const keys = new Set(picked.map((view) => view.key))
  const edges: MapEdge[] = []
  const pairs = new Set<string>()
  for (const view of picked) {
    for (const connection of view.connections) {
      if (!keys.has(connection.otherKey)) continue
      const pair = [view.key, connection.otherKey].sort().join('|')
      if (pairs.has(pair)) {
        const edge = edges.find((candidate) => candidate.key === pair)
        if (edge && connection.outgoing) edge.weight += connection.count
        continue
      }
      pairs.add(pair)
      edges.push({ key: pair, from: view.key, to: connection.otherKey, weight: connection.count })
    }
  }

  const { width, height } = size
  const cx = width / 2
  const cy = height / 2
  const radius = Math.min(width, height) * 0.38
  const pos = picked.map((_, i) => {
    const angle = (2 * Math.PI * i) / Math.max(1, picked.length) - Math.PI / 2
    return {
      x: cx + radius * Math.cos(angle) * (i === 0 && picked.length > 3 ? 0 : 1),
      y: cy + radius * Math.sin(angle) * (i === 0 && picked.length > 3 ? 0 : 1),
    }
  })
  const index = new Map(picked.map((view, i) => [view.key, i]))
  const ideal = Math.sqrt((width * height) / Math.max(1, picked.length)) * 0.6
  for (let step = 0; step < 200; step++) {
    const heat = 12 * (1 - step / 200) + 0.5
    const force = pos.map(() => ({ x: 0, y: 0 }))
    for (let i = 0; i < pos.length; i++) {
      for (let j = i + 1; j < pos.length; j++) {
        const dx = pos[i]!.x - pos[j]!.x
        const dy = pos[i]!.y - pos[j]!.y
        const d = Math.max(1, Math.hypot(dx, dy))
        const push = (ideal * ideal) / d
        force[i]!.x += (dx / d) * push
        force[i]!.y += (dy / d) * push
        force[j]!.x -= (dx / d) * push
        force[j]!.y -= (dy / d) * push
      }
    }
    for (const edge of edges) {
      const i = index.get(edge.from)!
      const j = index.get(edge.to)!
      const dx = pos[i]!.x - pos[j]!.x
      const dy = pos[i]!.y - pos[j]!.y
      const d = Math.max(1, Math.hypot(dx, dy))
      const pull = (d * d) / ideal
      force[i]!.x -= (dx / d) * pull
      force[i]!.y -= (dy / d) * pull
      force[j]!.x += (dx / d) * pull
      force[j]!.y += (dy / d) * pull
    }
    pos.forEach((point, i) => {
      const f = force[i]!
      const length = Math.max(1, Math.hypot(f.x, f.y))
      point.x = Math.min(width - 60, Math.max(60, point.x + (f.x / length) * Math.min(length, heat)))
      point.y = Math.min(height - 30, Math.max(30, point.y + (f.y / length) * Math.min(length, heat)))
    })
  }

  const top = Math.max(1, ...picked.map((view) => view.weight))
  const nodes = picked.map((view, i) => ({
    key: view.key,
    name: view.name,
    x: Math.round(pos[i]!.x),
    y: Math.round(pos[i]!.y),
    r: 4 + Math.round((view.weight / top) * 6),
  }))
  return { nodes, edges }
}

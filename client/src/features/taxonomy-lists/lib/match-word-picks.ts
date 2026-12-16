import type { InjectionKey, Ref } from 'vue'
import type { MetadataCandidate, MetadataProviderKey } from '@bookorbit/types'
import type { MatchWordPick, WordPickField } from '@/features/book/composables/useMetadataDiff'

/**
 * Fork. What the metadata compare view hands its genre and tag rows so they can pick single words:
 * every likely match, and the diff's setter for words picked one by one.
 */
export interface MatchWordPicksContext {
  alternatives: Readonly<Ref<readonly MetadataCandidate[]>>
  setWordPicks: (key: WordPickField, words: readonly MatchWordPick[]) => void
}

export const MATCH_WORD_PICKS: InjectionKey<MatchWordPicksContext> = Symbol('matchWordPicks')

export type WordTargetKind = 'genre' | 'tag' | 'age'

export interface WordTarget {
  name: string
  kind: WordTargetKind
}

/** Where the approved lists send a word a result offered. */
export type WordLanding =
  { state: 'listed'; targets: WordTarget[] } | { state: 'pick'; choices: WordTarget[] } | { state: 'unknown' } | { state: 'drop' }

/** One list word on offer, with every result that offered it and the words it came from. */
export interface BankWord {
  name: string
  kind: WordTargetKind
  providers: MetadataProviderKey[]
  candidates: MetadataCandidate[]
  /** The offered spellings that lead to it, where they differ from its own. */
  from: string[]
}

/** A word that needs a decision first: not on the lists, or one the lists let each book choose for. */
export interface BankOffWord {
  word: string
  providers: MetadataProviderKey[]
  candidates: MetadataCandidate[]
  choices: WordTarget[]
}

export interface WordBank {
  words: BankWord[]
  pick: BankOffWord[]
  unknown: BankOffWord[]
  dropped: string[]
}

export interface WordSource {
  candidate: MetadataCandidate
  words: readonly string[]
}

export function wordKey(word: string): string {
  return word.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function pickFieldOf(kind: WordTargetKind): MatchWordPick['field'] {
  return kind === 'age' ? 'ageGroup' : kind === 'tag' ? 'tags' : 'genres'
}

function addOffer<T extends { providers: MetadataProviderKey[]; candidates: MetadataCandidate[] }>(entry: T, candidate: MetadataCandidate) {
  if (!entry.candidates.includes(candidate)) entry.candidates.push(candidate)
  if (!entry.providers.includes(candidate.provider)) entry.providers.push(candidate.provider)
}

function byAgreement<T extends { providers: unknown[] }>(name: (entry: T) => string) {
  return (a: T, b: T) => b.providers.length - a.providers.length || name(a).localeCompare(name(b), undefined, { sensitivity: 'base' })
}

/** Every word the results offer, once each, sorted by the lists and by how many sites agree on it. */
export function buildWordBank(sources: readonly WordSource[], classify: (word: string) => WordLanding): WordBank {
  const words = new Map<string, BankWord>()
  const pick = new Map<string, BankOffWord>()
  const unknown = new Map<string, BankOffWord>()
  const dropped = new Map<string, string>()
  for (const { candidate, words: offered } of sources) {
    for (const raw of offered) {
      const word = raw.trim()
      if (!word) continue
      const landing = classify(word)
      if (landing.state === 'drop') {
        if (!dropped.has(wordKey(word))) dropped.set(wordKey(word), word)
        continue
      }
      if (landing.state === 'pick' || landing.state === 'unknown') {
        const bucket = landing.state === 'pick' ? pick : unknown
        let entry = bucket.get(wordKey(word))
        if (!entry)
          bucket.set(wordKey(word), (entry = { word, providers: [], candidates: [], choices: landing.state === 'pick' ? landing.choices : [] }))
        addOffer(entry, candidate)
        continue
      }
      for (const target of landing.targets) {
        const key = `${target.kind}:${wordKey(target.name)}`
        let entry = words.get(key)
        if (!entry) words.set(key, (entry = { name: target.name, kind: target.kind, providers: [], candidates: [], from: [] }))
        addOffer(entry, candidate)
        if (wordKey(word) !== wordKey(target.name) && !entry.from.some((spelling) => wordKey(spelling) === wordKey(word))) entry.from.push(word)
      }
    }
  }
  return {
    words: [...words.values()].sort(byAgreement((entry) => entry.name)),
    pick: [...pick.values()].sort(byAgreement((entry) => entry.word)),
    unknown: [...unknown.values()].sort(byAgreement((entry) => entry.word)),
    dropped: [...dropped.values()],
  }
}

/** List words that two or more sites offer. Age groups are left out: a book takes only one. */
export function agreedWords(bank: WordBank): BankWord[] {
  return bank.words.filter((word) => word.kind !== 'age' && word.providers.length >= 2)
}

export function isPicked(selection: readonly MatchWordPick[], target: WordTarget): boolean {
  const field = pickFieldOf(target.kind)
  return selection.some((pick) => pick.field === field && wordKey(pick.word) === wordKey(target.name))
}

/** The selection with `target` added, or taken out when it is already there. A book keeps one age group. */
export function toggleWord(selection: readonly MatchWordPick[], target: WordTarget, from: MetadataCandidate[]): MatchWordPick[] {
  const field = pickFieldOf(target.kind)
  if (isPicked(selection, target)) return selection.filter((pick) => !(pick.field === field && wordKey(pick.word) === wordKey(target.name)))
  const kept = field === 'ageGroup' ? selection.filter((pick) => pick.field !== 'ageGroup') : [...selection]
  return [...kept, { word: target.name, field, from }]
}

/** The selection with every word in `words` added; ones already picked stay as they are. */
export function addWords(selection: readonly MatchWordPick[], words: readonly BankWord[]): MatchWordPick[] {
  let next = [...selection]
  for (const word of words) if (!isPicked(next, word)) next = toggleWord(next, word, word.candidates)
  return next
}

/** Where a whole result's list lands, for showing a row that took it whole as picked words. */
export function picksFromList(words: readonly string[], candidate: MetadataCandidate, classify: (word: string) => WordLanding): MatchWordPick[] {
  let next: MatchWordPick[] = []
  for (const word of words) {
    const landing = classify(word)
    if (landing.state !== 'listed') continue
    for (const target of landing.targets) if (!isPicked(next, target)) next = toggleWord(next, target, [candidate])
  }
  return next
}

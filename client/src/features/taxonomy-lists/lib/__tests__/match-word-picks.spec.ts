import { describe, expect, it } from 'vitest'
import type { MetadataCandidate } from '@bookorbit/types'
import { addWords, agreedWords, buildWordBank, isPicked, picksFromList, toggleWord, type WordLanding } from '../match-word-picks'

const audible = { provider: 'audible', providerId: 'a1' } as MetadataCandidate
const hardcover = { provider: 'hardcover', providerId: 'h1' } as MetadataCandidate
const goodreads = { provider: 'goodreads', providerId: 'g1' } as MetadataCandidate

const LANDINGS: Record<string, WordLanding> = {
  romance: { state: 'listed', targets: [{ name: 'Romance', kind: 'genre' }] },
  vampires: { state: 'listed', targets: [{ name: 'Vampires', kind: 'tag' }] },
  lgbtq: { state: 'listed', targets: [{ name: 'LGBTQ+', kind: 'tag' }] },
  queer: { state: 'listed', targets: [{ name: 'LGBTQ+', kind: 'tag' }] },
  'paranormal romance': {
    state: 'listed',
    targets: [
      { name: 'Paranormal', kind: 'genre' },
      { name: 'Romance', kind: 'genre' },
    ],
  },
  adult: { state: 'listed', targets: [{ name: 'Adult', kind: 'age' }] },
  'young adult': { state: 'listed', targets: [{ name: 'Young Adult', kind: 'age' }] },
  fiction: { state: 'drop' },
  'family & relationships': {
    state: 'pick',
    choices: [
      { name: 'Family', kind: 'tag' },
      { name: 'Friendship', kind: 'tag' },
    ],
  },
}

function classify(word: string): WordLanding {
  return LANDINGS[word.toLowerCase()] ?? { state: 'unknown' }
}

describe('buildWordBank', () => {
  const bank = buildWordBank(
    [
      { candidate: audible, words: ['Romance', 'Fiction', 'Adult'] },
      { candidate: hardcover, words: ['Romance', 'Vampires', 'LGBTQ', 'sapphic'] },
      { candidate: goodreads, words: ['Paranormal Romance', 'Queer', 'Vampires', 'Family & Relationships', 'fiction'] },
    ],
    classify,
  )

  it('lists each list word once, most agreed first, with every site that offered it', () => {
    const romance = bank.words.find((word) => word.name === 'Romance')
    expect(bank.words[0]?.name).toBe('Romance')
    expect(romance?.providers).toEqual(['audible', 'hardcover', 'goodreads'])
    expect(romance?.from).toEqual(['Paranormal Romance'])
  })

  it('joins translated spellings onto the list word they lead to', () => {
    const lgbtq = bank.words.find((word) => word.name === 'LGBTQ+')
    expect(lgbtq?.kind).toBe('tag')
    expect(lgbtq?.from).toEqual(['LGBTQ', 'Queer'])
    expect(lgbtq?.candidates).toEqual([hardcover, goodreads])
  })

  it('keeps unknown, pick-per-book and dropped words apart', () => {
    expect(bank.unknown.map((entry) => entry.word)).toEqual(['sapphic'])
    expect(bank.pick.map((entry) => entry.choices.map((choice) => choice.name))).toEqual([['Family', 'Friendship']])
    expect(bank.dropped).toEqual(['Fiction'])
  })

  it('agrees on words two sites offer, never an age group', () => {
    expect(agreedWords(bank).map((word) => word.name)).toEqual(['Romance', 'LGBTQ+', 'Vampires'])
  })
})

describe('picking words', () => {
  it('toggles a word in and out', () => {
    const picked = toggleWord([], { name: 'Romance', kind: 'genre' }, [audible])
    expect(picked).toEqual([{ word: 'Romance', field: 'genres', from: [audible] }])
    expect(toggleWord(picked, { name: 'romance', kind: 'genre' }, [audible])).toEqual([])
  })

  it('keeps one age group', () => {
    let picked = toggleWord([], { name: 'Adult', kind: 'age' }, [audible])
    picked = toggleWord(picked, { name: 'Young Adult', kind: 'age' }, [goodreads])
    expect(picked).toEqual([{ word: 'Young Adult', field: 'ageGroup', from: [goodreads] }])
  })

  it('adds agreed words without dropping ones already picked', () => {
    const bank = buildWordBank(
      [
        { candidate: audible, words: ['Romance', 'Vampires'] },
        { candidate: hardcover, words: ['Romance', 'Vampires'] },
      ],
      classify,
    )
    const start = toggleWord([], { name: 'Romance', kind: 'genre' }, [audible])
    const next = addWords(start, agreedWords(bank))
    expect(next.map((pick) => pick.word)).toEqual(['Romance', 'Vampires'])
    expect(isPicked(next, { name: 'Vampires', kind: 'tag' })).toBe(true)
  })

  it('reads a whole result as the list words it holds', () => {
    expect(picksFromList(['Paranormal Romance', 'sapphic', 'Fiction'], goodreads, classify).map((pick) => pick.word)).toEqual([
      'Paranormal',
      'Romance',
    ])
  })
})

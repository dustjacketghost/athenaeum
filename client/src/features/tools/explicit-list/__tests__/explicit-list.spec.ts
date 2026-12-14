import { describe, expect, it } from 'vitest'

import { chunkIds, isDefaultGroup, parseBookIds, parseCsvRows, parseExplicitCsv } from '../utils/explicit-list'

describe('parseCsvRows', () => {
  it('follows quoted cells across commas, quotes and line breaks, and drops a byte order mark', () => {
    const text = '﻿Title,BookId\r\n"Dune, Part ""One""",5\n"Two\nlines",6\n\n'
    expect(parseCsvRows(text)).toEqual([
      ['Title', 'BookId'],
      ['Dune, Part "One"', '5'],
      ['Two\nlines', '6'],
    ])
  })

  it('keeps a last row with no line break', () => {
    expect(parseCsvRows('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
  })
})

describe('parseBookIds', () => {
  it('reads ids separated by anything, once each, in order', () => {
    expect(parseBookIds('12, 7\n12 0 x 99')).toEqual([12, 7, 99])
    expect(parseBookIds('none here')).toEqual([])
  })
})

describe('parseExplicitCsv', () => {
  it('groups the review by category and confidence, each book once', () => {
    const text = [
      'Category,Confidence,Title,BookId',
      'Explicit,High,A,1',
      'Explicit,Lower,B,2',
      'Explicit,High,C,3',
      'Explicit,High,A again,1',
      'None known,,D,4',
      'Unknown,,E,x',
    ].join('\n')
    const parsed = parseExplicitCsv(text)
    expect(parsed.kind).toBe('groups')
    if (parsed.kind !== 'groups') return
    expect(parsed.groups.map((group) => [group.category, group.confidence, group.bookIds])).toEqual([
      ['Explicit', 'High', [1, 3]],
      ['Explicit', 'Lower', [2]],
      ['None known', '', [4]],
    ])
    expect(parsed.groups.filter(isDefaultGroup).map((group) => group.confidence)).toEqual(['High'])
  })

  it('reads a plain id column when there are no categories', () => {
    expect(parseExplicitCsv('Book ID,Title\n5,Dune\n5,Dune\n8,Emma')).toEqual({ kind: 'ids', bookIds: [5, 8] })
  })

  it('says what is wrong with a file it cannot use', () => {
    expect(parseExplicitCsv('')).toEqual({ kind: 'error', reason: 'empty' })
    expect(parseExplicitCsv('Title\nDune')).toEqual({ kind: 'error', reason: 'noIdColumn' })
    expect(parseExplicitCsv('BookId\nabc')).toEqual({ kind: 'error', reason: 'empty' })
    expect(parseExplicitCsv('Category,BookId\nExplicit,')).toEqual({ kind: 'error', reason: 'empty' })
  })

  it('ticks explicit groups with no confidence column too', () => {
    expect(isDefaultGroup({ key: 'k', category: 'explicit', confidence: '', bookIds: [] })).toBe(true)
    expect(isDefaultGroup({ key: 'k', category: 'Some sex, not graphic', confidence: 'High', bookIds: [] })).toBe(false)
  })
})

describe('chunkIds', () => {
  it('splits a list into parts of a set size', () => {
    expect(chunkIds([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(chunkIds([], 2)).toEqual([])
  })
})

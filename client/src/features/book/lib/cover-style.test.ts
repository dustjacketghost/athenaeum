import { describe, expect, it } from 'vitest'
import { coverStyleShape, styledCardCover } from './cover-style'

describe('coverStyleShape', () => {
  it('leaves each grid its own shape when automatic', () => {
    expect(coverStyleShape('auto')).toBeNull()
  })

  it('makes every grid square for audiobook covers and portrait for ebook covers', () => {
    expect(coverStyleShape('audio')).toBe('1/1')
    expect(coverStyleShape('ebook')).toBe('2/3')
  })
})

describe('styledCardCover', () => {
  const ebookOnly = { coverAspectRatio: '2/3' as const, hasCover: true, coverSlots: { ebook: true, audio: false } }
  const ebookWithChosenAudio = { coverAspectRatio: '2/3' as const, hasCover: true, coverSlots: { ebook: true, audio: true } }
  const audiobook = { coverAspectRatio: '1/1' as const, hasCover: true, coverSlots: { ebook: false, audio: true } }

  it('does nothing when automatic', () => {
    expect(styledCardCover(ebookOnly, 'auto')).toBeNull()
  })

  it('draws the square placeholder for a book with no audiobook cover, never its ebook cover', () => {
    expect(styledCardCover(ebookOnly, 'audio')).toEqual({ coverAspectRatio: '1/1', coverMedium: undefined, hasArt: false })
  })

  it('asks for the audiobook cover by name when the book shows its ebook cover by default', () => {
    expect(styledCardCover(ebookWithChosenAudio, 'audio')).toEqual({ coverAspectRatio: '1/1', coverMedium: 'audio', hasArt: true })
  })

  it('reuses the default cover address when the book already shows the chosen kind', () => {
    expect(styledCardCover(audiobook, 'audio')).toEqual({ coverAspectRatio: '1/1', coverMedium: undefined, hasArt: true })
    expect(styledCardCover(ebookOnly, 'ebook')).toEqual({ coverAspectRatio: '2/3', coverMedium: undefined, hasArt: true })
  })

  it('draws the portrait placeholder for an audiobook with no ebook cover', () => {
    expect(styledCardCover(audiobook, 'ebook')).toEqual({ coverAspectRatio: '2/3', coverMedium: undefined, hasArt: false })
  })

  it('falls back to the default face shape for a book whose covers have no slots yet', () => {
    const legacySquare = { coverAspectRatio: '1/1' as const, hasCover: true }
    const legacyPortrait = { coverAspectRatio: '2/3' as const, hasCover: true }
    expect(styledCardCover(legacySquare, 'audio')?.hasArt).toBe(true)
    expect(styledCardCover(legacyPortrait, 'audio')?.hasArt).toBe(false)
  })

  it('shows no art for a book without any cover', () => {
    expect(styledCardCover({ ...ebookWithChosenAudio, hasCover: false }, 'audio')?.hasArt).toBe(false)
  })
})

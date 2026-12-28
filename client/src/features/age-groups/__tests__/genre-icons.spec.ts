import { describe, expect, it } from 'vitest'
import { genreIconFor } from '../lib/genre-icons'
import { taxonomyIconBody } from '../lib/taxonomy-icons'

describe('genreIconFor', () => {
  it('gives each of the fifteen genres the icon picked for it', () => {
    expect(genreIconFor('Fantasy')).toBe('hugeicons:potion')
    expect(genreIconFor('Science Fiction')).toBe('keyline-icons:alien')
    expect(genreIconFor('Non-Fiction')).toBe('reicon:lightbulb')
    expect(genreIconFor('Self-Help')).toBe('hugeicons:sprout')
    expect(genreIconFor('LitRPG')).toBe('iconoven:dice-d20')
    expect(genreIconFor('Realistic Fiction')).toBe('keyline-icons:buildings')
  })

  it('matches provider spellings by their words, and leaves unknown genres to the shared icon', () => {
    expect(genreIconFor('  paranormal   romance ')).toBe('solar:moon-stars-linear')
    expect(genreIconFor('Crime Fiction')).toBe('keyline-icons:fingerprint-pattern')
    expect(genreIconFor('Romantic Suspense')).toBe('solar:heart-linear')
    expect(genreIconFor('Westerns')).toBeNull()
    expect(genreIconFor('')).toBeNull()
  })

  it('only names icons that are bundled', () => {
    for (const name of [
      'Adventure',
      'Fantasy',
      'Historical',
      'Horror',
      'Literary Fiction',
      'LitRPG',
      'Memoir',
      'Mystery',
      'Non-Fiction',
      'Paranormal',
      'Realistic Fiction',
      'Romance',
      'Science Fiction',
      'Self-Help',
      'Thriller',
    ]) {
      expect(taxonomyIconBody(genreIconFor(name))).toBeTruthy()
    }
  })
})

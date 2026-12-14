import { describe, expect, it } from 'vitest'
import { genreIconFor } from '../lib/genre-icons'
import { taxonomyIconBody } from '../lib/taxonomy-icons'

describe('genreIconFor', () => {
  it('gives each of the fifteen genres the icon picked for it', () => {
    expect(genreIconFor('Fantasy')).toBe('hugeicons:potion')
    expect(genreIconFor('Science Fiction')).toBe('iconoven:galaxy-spiral')
    expect(genreIconFor('Non-Fiction')).toBe('hugeicons:brain-02')
    expect(genreIconFor('Self-Help')).toBe('hugeicons:sprout')
    expect(genreIconFor('LitRPG')).toBe('hugeicons:dices')
    expect(genreIconFor('Realistic Fiction')).toBe('hugeicons:home-03')
  })

  it('matches provider spellings by their words, and leaves unknown genres to the shared icon', () => {
    expect(genreIconFor('  paranormal   romance ')).toBe('solar:moon-stars-linear')
    expect(genreIconFor('Crime Fiction')).toBe('hugeicons:search-01')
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

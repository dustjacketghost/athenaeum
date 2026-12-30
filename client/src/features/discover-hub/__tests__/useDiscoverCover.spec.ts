import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { DiscoverSuggestion } from '@bookorbit/types'
import { useDisplaySettings } from '@/composables/useDisplaySettings'
import BookCoverArtwork from '@/features/book/components/BookCoverArtwork.vue'
import { shelfCover } from '@/features/dashboard/lib/shelf-tiles'
import DiscoveryGrid from '@/features/discover/components/DiscoveryGrid.vue'

vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: ref({ id: 1 }) }) }))
vi.mock('@/lib/api', () => ({ api: vi.fn<() => Promise<unknown>>() }))

function book(workKey: string, coverShape: DiscoverSuggestion['coverShape']): DiscoverSuggestion {
  return {
    workKey,
    coverShape,
    title: workKey,
    authors: [],
    narrators: [],
    links: [],
    coverUrl: `https://covers.example/${workKey}.jpg`,
    score: 1,
    reasons: [],
    sourceScores: {},
  }
}

const { coverStyle, bookCoverDisplayMode } = useDisplaySettings()

function covers() {
  const wrapper = mount(DiscoveryGrid, { props: { items: [book('tall', 'portrait'), book('wide', 'square')] } })
  const tiles = wrapper.findAll('li')
  return wrapper.findAllComponents(BookCoverArtwork).map((art, index) => ({
    square: tiles[index]!.classes().includes(shelfCover('square').tile),
    ratio: art.props('frameAspectRatio'),
    mode: art.props('mode'),
    fittedSpine: tiles[index]!.find('.book-cover-surface--spine-fitted').exists(),
  }))
}

describe('Discover covers follow the cover style', () => {
  afterEach(() => {
    coverStyle.value = 'auto'
    bookCoverDisplayMode.value = 'blurred-fit'
  })

  it('keeps each book in its own shape on Automatic', () => {
    expect(covers()).toEqual([
      { square: false, ratio: '2/3', mode: 'fill-crop', fittedSpine: false },
      { square: true, ratio: '1/1', mode: 'fill-crop', fittedSpine: false },
    ])
  })

  it('draws every book square on Audiobook, a tall picture fitted rather than cropped', () => {
    coverStyle.value = 'audio'
    expect(covers()).toEqual([
      { square: true, ratio: '1/1', mode: 'blurred-fit', fittedSpine: true },
      { square: true, ratio: '1/1', mode: 'fill-crop', fittedSpine: false },
    ])
  })

  it('draws every book tall on Ebook and fits a square picture the way the reader fits covers', () => {
    coverStyle.value = 'ebook'
    bookCoverDisplayMode.value = 'natural-bottom'
    expect(covers()).toEqual([
      { square: false, ratio: '2/3', mode: 'fill-crop', fittedSpine: false },
      { square: false, ratio: '2/3', mode: 'natural-bottom', fittedSpine: true },
    ])
  })
})

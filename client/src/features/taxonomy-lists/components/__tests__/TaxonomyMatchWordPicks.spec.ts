import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { MetadataCandidate, MetadataProviderInfo, MetadataSource } from '@bookorbit/types'

vi.mock('@/lib/api', () => ({ api: vi.fn<() => unknown>() }))
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ isSuperuser: { value: true }, hasPermission: () => true }),
}))
vi.mock('vue-sonner', () => ({
  toast: {
    error: vi.fn<(message: string) => void>(),
    success: vi.fn<(message: string, options?: { action?: { onClick: () => void } }) => void>(),
    info: vi.fn<(message: string) => void>(),
  },
}))

import { toast } from 'vue-sonner'
import { api } from '@/lib/api'
import type { MetadataDiffApply } from '@/features/book/composables/useMetadataDiff'
import MetadataMatchWorkspace from '@/features/book/components/metadata-match/MetadataMatchWorkspace.vue'

const TAGS = ['LGBTQ+', 'Slow Burn', 'Vampires', 'Witches']
const json = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status })

const current: MetadataSource = {
  title: 'Night Tales',
  subtitle: null,
  authors: ['Ada Writer'],
  genres: ['Fantasy'],
  tags: ['LGBTQ+'],
  description: null,
  publisher: null,
  publishedDate: null,
  publishedYear: null,
  language: null,
  pageCount: null,
  seriesName: null,
  seriesIndex: null,
  isbn10: null,
  isbn13: null,
  narrators: [],
  durationSeconds: null,
  abridged: null,
  hardcoverEditionId: null,
  communityRatings: [],
}

const providers: MetadataProviderInfo[] = [
  { key: 'hardcover', label: 'Hardcover', identifiable: true },
  { key: 'audible', label: 'Audible', identifiable: true },
]

/** The longer title puts it under "Probably different books", whose words only show while it is open. */
const hardcover: MetadataCandidate = {
  provider: 'hardcover',
  providerId: 'hc-1',
  title: 'Night Tales: A Collection',
  authors: ['Ada Writer'],
  genres: ['Horror'],
  tags: ['Vampires', 'Witches', 'Moonlit'],
}
const audible: MetadataCandidate = {
  provider: 'audible',
  providerId: 'au-1',
  title: 'Night Tales',
  authors: ['Ada Writer'],
  description: 'Stories after dark.',
}

let wrapper: VueWrapper

beforeEach(() => {
  vi.mocked(toast.success).mockClear()
  vi.mocked(api).mockImplementation(async (url, init) => {
    const path = String(url)
    if (init?.method === 'POST') return json({ id: 99, name: 'Moonlit', kind: 'tag' })
    if (init?.method === 'DELETE') return json(null, 204)
    if (path.endsWith('/genre-policy')) return json({ enabled: true, genres: ['Fantasy', 'Horror'], tags: TAGS, fromLists: true })
    if (path.endsWith('/taxonomy-lists')) {
      const words = [
        { id: 1, name: 'Fantasy', kind: 'genre' },
        { id: 2, name: 'Horror', kind: 'genre' },
        ...TAGS.map((name, index) => ({ id: 10 + index, name, kind: 'tag' })),
      ]
      return json({ enabled: true, words, translations: [], ageGroups: [] })
    }
    return json([])
  })
})

afterEach(() => wrapper.unmount())

async function openHardcover(results: MetadataCandidate[] = [hardcover, audible]) {
  wrapper = mount(MetadataMatchWorkspace, {
    attachTo: document.body,
    props: {
      current,
      coverMedium: 'audio',
      searchDefaults: {},
      providers,
      results,
      providerCounts: { hardcover: 1, audible: 1 },
      selectedProviders: ['hardcover', 'audible'],
      interruptedProviders: [],
      isStreaming: false,
      hasSearched: true,
    },
  })
  await flushPromises()
  const others = wrapper.findAll('button').find((button) => button.text().includes('Probably different books'))
  await others!.trigger('click')
  await openResult('Hardcover')
}

async function openResult(label: string) {
  const row = wrapper.findAll('[data-match-results] button[class*="grid"]').find((button) => button.text().includes(label))
  await row!.trigger('click')
  await flushPromises()
}

function word(field: string, name: string) {
  return wrapper
    .get(`[data-field-key="${field}"]`)
    .findAll('[data-testid="match-word"]')
    .find((button) => button.text().startsWith(name))
}

async function pick(field: string, name: string) {
  await word(field, name)!.trigger('click')
  await flushPromises()
}

async function applied() {
  const button = wrapper.findAll('button').find((entry) => entry.text().startsWith('Apply'))
  await button!.trigger('click')
  const [patch] = wrapper.emitted<[MetadataDiffApply]>('apply')!.at(-1)!
  return patch.formPatch
}

describe('TaxonomyMatchWordPicks', () => {
  it('keeps words picked from an unlikely match when another result is opened', async () => {
    await openHardcover()
    await pick('tags', 'Vampires')
    await pick('tags', 'Witches')
    await pick('genres', 'Horror')

    await openResult('Audible')

    expect(word('tags', 'Vampires')!.attributes('aria-pressed')).toBe('true')
    expect(await applied()).toMatchObject({ tags: ['LGBTQ+', 'Vampires', 'Witches'], genres: ['Fantasy', 'Horror'] })
  })

  it('keeps picked words when the site they came from is switched off', async () => {
    await openHardcover()
    await pick('tags', 'Vampires')

    await wrapper.setProps({ results: [audible] })
    await flushPromises()

    expect((await applied()).tags).toEqual(['LGBTQ+', 'Vampires'])
  })

  it('still lets a kept word be unpicked from another result', async () => {
    await openHardcover()
    await pick('tags', 'Vampires')
    await pick('tags', 'Witches')
    await openResult('Audible')

    await pick('tags', 'Vampires')

    expect((await applied()).tags).toEqual(['LGBTQ+', 'Witches'])
  })

  it('offers words a new search adds to a result already picked from', async () => {
    await openHardcover()
    await pick('tags', 'Vampires')

    await wrapper.setProps({ results: [{ ...hardcover, tags: ['Slow Burn'] }, audible] })
    await flushPromises()
    await pick('tags', 'Slow Burn')

    expect((await applied()).tags).toEqual(['LGBTQ+', 'Vampires', 'Slow Burn'])
  })

  it('drops a picked word once the list change that approved it is undone', async () => {
    await openHardcover()
    await pick('tags', 'Vampires')
    await wrapper.get('[data-field-key="tags"] [data-testid="match-word-unknown"]').trigger('click')
    await flushPromises()
    document.querySelector<HTMLButtonElement>('[data-testid="taxonomy-add-tag"]')!.click()
    await flushPromises()
    expect(word('tags', 'Moonlit')!.attributes('aria-pressed')).toBe('true')

    const options = vi.mocked(toast.success).mock.calls.at(-1)![1] as unknown as { action: { onClick: () => void } }
    options.action.onClick()
    await flushPromises()

    expect((await applied()).tags).toEqual(['LGBTQ+', 'Vampires'])
  })
})

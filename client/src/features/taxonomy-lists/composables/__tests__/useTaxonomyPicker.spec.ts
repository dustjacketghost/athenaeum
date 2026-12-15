import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('@/lib/api', () => ({ api: vi.fn<() => unknown>() }))
const canManage = { value: true }
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ isSuperuser: { value: true }, hasPermission: () => canManage.value }),
}))
vi.mock('vue-sonner', () => ({
  toast: { error: vi.fn<(message: string) => void>(), success: vi.fn<(message: string) => void>(), info: vi.fn<(message: string) => void>() },
}))

import { toast } from 'vue-sonner'
import { api } from '@/lib/api'
import { useTaxonomyPicker } from '../useTaxonomyPicker'

const mockApi = vi.mocked(api)
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

let words = [
  { id: 1, name: 'Paranormal', kind: 'genre', group: null },
  { id: 2, name: 'Romance', kind: 'genre', group: null },
  { id: 3, name: 'Witches', kind: 'tag', group: 'Creatures & magic' },
  { id: 4, name: 'Cozy', kind: 'tag', group: 'Mood & style' },
]

function policy() {
  const tags = words.filter((word) => word.kind === 'tag')
  return {
    enabled: true,
    genres: words.filter((word) => word.kind === 'genre').map((word) => word.name),
    tags: tags.map((word) => word.name),
    fromLists: true,
    tagGroups: Object.fromEntries(tags.filter((word) => word.group).map((word) => [word.name, word.group])),
  }
}

function route(extra: Record<string, (body: Record<string, unknown>) => Response> = {}) {
  const calls: Array<{ key: string; body: unknown }> = []
  mockApi.mockImplementation(async (url, init) => {
    const key = `${init?.method ?? 'GET'} ${String(url)}`
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ key, body })
    if (extra[key]) return extra[key](body)
    if (key === 'GET /api/v1/genre-policy') return json(policy())
    if (key === 'GET /api/v1/taxonomy-lists') return json({ enabled: true, words, translations: [], ageGroups: [] })
    throw new Error(`unexpected ${key}`)
  })
  return calls
}

async function setup(start: { genres?: string[]; tags?: string[]; tagsLocked?: boolean } = {}) {
  const genres = ref(start.genres ?? ['Paranormal'])
  const tags = ref(start.tags ?? ['Witches', 'Witchy Vibes'])
  let picker!: ReturnType<typeof useTaxonomyPicker>
  mount(
    defineComponent({
      setup() {
        picker = useTaxonomyPicker(genres, tags, { tagsLocked: () => start.tagsLocked === true })
        return () => null
      },
    }),
  )
  await picker.load()
  await flushPromises()
  return { picker, genres, tags }
}

describe('useTaxonomyPicker', () => {
  beforeEach(() => {
    mockApi.mockReset()
    vi.mocked(toast.error).mockReset()
    canManage.value = true
    words = [
      { id: 1, name: 'Paranormal', kind: 'genre', group: null },
      { id: 2, name: 'Romance', kind: 'genre', group: null },
      { id: 3, name: 'Witches', kind: 'tag', group: 'Creatures & magic' },
      { id: 4, name: 'Cozy', kind: 'tag', group: 'Mood & style' },
    ]
  })

  it('ticks and unticks list words in the right box, and groups the tags', async () => {
    route()
    const { picker, genres, tags } = await setup()
    expect(picker.shownGroups.value.map((group) => group.name)).toEqual(['Creatures & magic', 'Mood & style'])
    picker.toggle('Romance', 'genre')
    picker.toggle('Witches', 'tag')
    expect(genres.value).toEqual(['Paranormal', 'Romance'])
    expect(tags.value).toEqual(['Witchy Vibes'])
    expect(picker.offList.value).toEqual([{ word: 'Witchy Vibes', field: 'tag' }])
  })

  it('leaves a locked box alone', async () => {
    route()
    const { picker, tags } = await setup({ tagsLocked: true })
    picker.toggle('Cozy', 'tag')
    expect(tags.value).toEqual(['Witches', 'Witchy Vibes'])
  })

  it('adds a searched word to a list and ticks it for the book', async () => {
    const calls = route({
      'POST /api/v1/taxonomy-lists/words': (body) => {
        const word = { id: 9, name: String(body.name), kind: String(body.kind), group: (body.group as string) ?? null }
        words = [...words, word]
        return json(word)
      },
    })
    const { picker, tags } = await setup()
    picker.setQuery('Cottagecore')
    expect(picker.newWord.value).toBe('Cottagecore')
    await picker.addListWord('Cottagecore', 'tag', null, true)
    await flushPromises()
    expect(calls.find((call) => call.key === 'POST /api/v1/taxonomy-lists/words')?.body).toEqual({ name: 'Cottagecore', kind: 'tag' })
    expect(tags.value).toContain('Cottagecore')
    expect(picker.tagWords.value).toContain('Cottagecore')
    expect(picker.query.value).toBe('')
  })

  it('follows a rename and a move to the other list in the book boxes', async () => {
    route({
      'PATCH /api/v1/taxonomy-lists/words/3': (body) => {
        const before = words.find((word) => word.id === 3)!
        const after = { ...before, ...body, group: body.kind === 'genre' ? null : before.group } as (typeof words)[number]
        words = words.map((word) => (word.id === 3 ? after : word))
        return json(after)
      },
    })
    const { picker, genres, tags } = await setup()
    await picker.updateListWord('Witches', { name: 'Witchcraft' })
    expect(tags.value).toEqual(['Witchcraft', 'Witchy Vibes'])
    await picker.updateListWord('Witchcraft', { kind: 'genre' })
    expect(tags.value).toEqual(['Witchy Vibes'])
    expect(genres.value).toEqual(['Paranormal', 'Witchcraft'])
  })

  it('leaves a locked box alone when a list word is renamed', async () => {
    route({
      'PATCH /api/v1/taxonomy-lists/words/3': (body) => {
        const after = { ...words.find((word) => word.id === 3)!, ...body } as (typeof words)[number]
        words = words.map((word) => (word.id === 3 ? after : word))
        return json(after)
      },
    })
    const { picker, tags } = await setup({ tagsLocked: true })
    await picker.updateListWord('Witches', { name: 'Witchcraft' })
    expect(tags.value).toEqual(['Witches', 'Witchy Vibes'])
  })

  it('moves a tag to another group', async () => {
    const calls = route({
      'PATCH /api/v1/taxonomy-lists/words/4': (body) => {
        words = words.map((word) => (word.id === 4 ? { ...word, group: body.group as string | null } : word))
        return json(words.find((word) => word.id === 4))
      },
    })
    const { picker } = await setup()
    await picker.updateListWord('Cozy', { group: 'Themes' })
    await flushPromises()
    expect(calls.find((call) => call.key.startsWith('PATCH'))?.body).toEqual({ group: 'Themes' })
    expect(picker.groupOf('Cozy')).toBe('Themes')
  })

  it('shows the server reason when a list word cannot be removed', async () => {
    route({
      'DELETE /api/v1/taxonomy-lists/words/3': () => json({ message: 'Translations still point at this word' }, 409),
    })
    const { picker } = await setup()
    expect(await picker.removeListWord('Witches')).toBe(false)
    expect(toast.error).toHaveBeenCalledWith('Translations still point at this word')
  })

  it('does not offer list editing to people who cannot manage the lists', async () => {
    canManage.value = false
    const calls = route()
    const { picker } = await setup()
    expect(picker.canManage.value).toBe(false)
    expect(calls.some((call) => call.key === 'GET /api/v1/taxonomy-lists')).toBe(false)
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('@/lib/api', () => ({ api: vi.fn<() => unknown>() }))
const canManage = { value: true }
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({ isSuperuser: { value: true }, hasPermission: () => canManage.value }),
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
import { useTaxonomyQuickDecide } from '../useTaxonomyQuickDecide'

const mockApi = vi.mocked(api)
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

const overview = {
  enabled: true,
  words: [
    { id: 1, name: 'Paranormal', kind: 'genre' },
    { id: 2, name: 'Romance', kind: 'genre' },
    { id: 3, name: 'Witches', kind: 'tag' },
    { id: 4, name: 'Cozy', kind: 'tag' },
  ],
  translations: [
    { id: 7, word: 'Cozy Mystery', action: 'same', targets: ['Mystery', 'Cozy'] },
    { id: 8, word: 'Fiction', action: 'drop', targets: [] },
    { id: 9, word: 'Love', action: 'pick', targets: ['Romance', 'Relationships'] },
  ],
  ageGroups: ['Young Adult'],
}

type Handler = (body: unknown) => Response
function route(handlers: Record<string, Handler>) {
  const calls: Array<{ key: string; body: unknown }> = []
  mockApi.mockImplementation(async (url, init) => {
    const key = `${init?.method ?? 'GET'} ${String(url)}`
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ key, body })
    const handler = handlers[key]
    if (!handler) throw new Error(`unexpected ${key}`)
    return handler(body)
  })
  return calls
}

const baseHandlers: Record<string, Handler> = {
  'GET /api/v1/taxonomy-lists': () => json(overview),
  'GET /api/v1/genre-policy': () => json({ enabled: true, genres: ['Paranormal', 'Romance'], tags: ['Witches', 'Cozy'], fromLists: true }),
}

async function setup(start: { genres?: string[]; tags?: string[] } = {}, extra: Record<string, Handler> = {}, scope?: () => unknown) {
  const calls = route({ ...baseHandlers, ...extra })
  const genres = ref(start.genres ?? ['Paranormal', 'Witchy Romance'])
  const tags = ref(start.tags ?? ['Witches', 'Cozy Paranormal'])
  let quick!: ReturnType<typeof useTaxonomyQuickDecide>
  mount(
    defineComponent({
      setup() {
        quick = useTaxonomyQuickDecide(genres, tags, { scope })
        return () => null
      },
    }),
  )
  await quick.load()
  await flushPromises()
  return { quick, genres, tags, calls }
}

function lastUndo(): () => void {
  const options = vi.mocked(toast.success).mock.calls.at(-1)?.[1] as { action: { onClick: () => void } }
  return options.action.onClick
}

describe('useTaxonomyQuickDecide', () => {
  beforeEach(() => {
    mockApi.mockReset()
    canManage.value = true
    vi.mocked(toast.success).mockReset()
    vi.mocked(toast.error).mockReset()
    vi.mocked(toast.info).mockReset()
  })

  it('tells list words, translated words and new words apart', async () => {
    const { quick } = await setup()

    expect(quick.status('paranormal').state).toBe('listed')
    expect(quick.status('Young Adult').state).toBe('listed')
    expect(quick.status('Cozy Mystery').state).toBe('translated')
    expect(quick.status('Witchy Romance').state).toBe('unknown')
  })

  it('stays out of the way for someone who cannot edit the lists', async () => {
    canManage.value = false
    const { quick, calls } = await setup()

    expect(quick.status('Witchy Romance').state).toBe('listed')
    expect(calls.some((call) => call.key === 'GET /api/v1/taxonomy-lists')).toBe(false)
  })

  it('skips the waiting words when loading the lists', async () => {
    const { calls } = await setup()

    expect(calls.map((call) => call.key)).not.toContain('GET /api/v1/taxonomy-lists/waiting')
  })

  it('adds a word to the tag list, moves it into Tags, and undoes both', async () => {
    const { quick, genres, tags, calls } = await setup(
      {},
      {
        'POST /api/v1/taxonomy-lists/words': () => json({ id: 20, name: 'Witchy Romance', kind: 'tag' }),
        'DELETE /api/v1/taxonomy-lists/words/20': () => new Response(null, { status: 204 }),
      },
    )

    expect(await quick.decide('Witchy Romance', 'genre', { action: 'tag' })).toBe(true)

    expect(calls.find((call) => call.key === 'POST /api/v1/taxonomy-lists/words')?.body).toEqual({ name: 'Witchy Romance', kind: 'tag' })
    expect(genres.value).toEqual(['Paranormal'])
    expect(tags.value).toEqual(['Witches', 'Cozy Paranormal', 'Witchy Romance'])

    lastUndo()()
    await flushPromises()

    expect(calls.map((call) => call.key)).toContain('DELETE /api/v1/taxonomy-lists/words/20')
    expect(genres.value).toEqual(['Paranormal', 'Witchy Romance'])
    expect(tags.value).toEqual(['Witches', 'Cozy Paranormal'])
  })

  it('translates a word into list words, each in its own box', async () => {
    const { quick, genres, tags, calls } = await setup(
      {},
      {
        'PUT /api/v1/taxonomy-lists/translations': () => json({ id: 30, word: 'Cozy Paranormal', action: 'same', targets: ['Paranormal', 'Cozy'] }),
      },
    )

    await quick.decide('Cozy Paranormal', 'tag', { action: 'same', targets: ['Paranormal', 'Cozy'] })

    expect(calls.find((call) => call.key === 'PUT /api/v1/taxonomy-lists/translations')?.body).toEqual({
      word: 'Cozy Paranormal',
      action: 'same',
      targets: ['Paranormal', 'Cozy'],
    })
    expect(genres.value).toEqual(['Paranormal', 'Witchy Romance'])
    expect(tags.value).toEqual(['Witches', 'Cozy'])
  })

  it('leaves out an excluded word and saves it as a drop translation', async () => {
    const { quick, genres, calls } = await setup(
      {},
      {
        'PUT /api/v1/taxonomy-lists/translations': () => json({ id: 31, word: 'Witchy Romance', action: 'drop', targets: [] }),
        'DELETE /api/v1/taxonomy-lists/translations/31': () => new Response(null, { status: 204 }),
      },
    )

    await quick.decide('Witchy Romance', 'genre', { action: 'drop' })

    expect(calls.find((call) => call.key === 'PUT /api/v1/taxonomy-lists/translations')?.body).toEqual({
      word: 'Witchy Romance',
      action: 'drop',
      targets: [],
    })
    expect(genres.value).toEqual(['Paranormal'])

    lastUndo()()
    await flushPromises()

    expect(genres.value).toEqual(['Paranormal', 'Witchy Romance'])
  })

  it('keeps the word and shows the server reason when saving fails', async () => {
    const { quick, genres } = await setup(
      {},
      {
        'POST /api/v1/taxonomy-lists/words': () => json({ message: 'That word is already on a list' }, 409),
      },
    )

    expect(await quick.decide('Witchy Romance', 'genre', { action: 'genre' })).toBe(false)

    expect(genres.value).toEqual(['Paranormal', 'Witchy Romance'])
    expect(toast.error).toHaveBeenCalledWith('That word is already on a list')
  })

  it('puts a typed list word in the box its list belongs to', async () => {
    const { quick, genres, tags } = await setup({ genres: [], tags: [] })

    quick.handleRejected('witches', 'genre')

    expect(genres.value).toEqual([])
    expect(tags.value).toEqual(['Witches'])
    expect(quick.typed.value).toBeNull()
  })

  it('applies a typed word the lists already translate', async () => {
    const { quick, genres, tags } = await setup({ genres: [], tags: [] })

    quick.handleRejected('Cozy Mystery', 'genre')
    quick.handleRejected('Fiction', 'genre')

    expect(genres.value).toEqual(['Mystery'])
    expect(tags.value).toEqual(['Cozy'])
    expect(toast.info).toHaveBeenCalledTimes(2)
  })

  it('offers the choices for a typed new word, and for a pick-per-book word adds only the chosen one', async () => {
    const { quick, genres } = await setup({ genres: [], tags: [] })

    quick.handleRejected('Cottagecore', 'tag')
    expect(quick.typed.value).toEqual({ word: 'Cottagecore', field: 'tag', state: 'unknown' })

    quick.handleRejected('Love', 'genre')
    // A pasted list can refuse several words: they wait their turn.
    expect(quick.typed.value?.word).toBe('Cottagecore')
    quick.dismissTyped()
    expect(quick.typed.value).toEqual({ word: 'Love', field: 'genre', state: 'pick', targets: ['Romance', 'Relationships'] })

    quick.choosePick('Romance')
    expect(genres.value).toEqual(['Romance'])
    expect(quick.typed.value).toBeNull()
  })

  it('adds a typed new word straight into the box it was typed in', async () => {
    const { quick, tags } = await setup(
      { genres: [], tags: [] },
      {
        'POST /api/v1/taxonomy-lists/words': () => json({ id: 21, name: 'Cottagecore', kind: 'tag' }),
      },
    )

    quick.handleRejected('Cottagecore', 'tag')
    await quick.decide('Cottagecore', 'tag', { action: 'tag' })

    expect(tags.value).toEqual(['Cottagecore'])
    expect(quick.typed.value).toBeNull()
  })

  it('keeps a list word on undo while another decision still uses it', async () => {
    let next = 40
    const { quick, genres } = await setup(
      { genres: ['Witchy Romance', 'Spooky Love'], tags: [] },
      {
        'PUT /api/v1/taxonomy-lists/translations': (body) => json({ id: next++, ...(body as object) }),
        'DELETE /api/v1/taxonomy-lists/translations/40': () => new Response(null, { status: 204 }),
        'DELETE /api/v1/taxonomy-lists/translations/41': () => new Response(null, { status: 204 }),
      },
    )

    await quick.decide('Witchy Romance', 'genre', { action: 'same', targets: ['Romance'] })
    const undoFirst = lastUndo()
    await quick.decide('Spooky Love', 'genre', { action: 'same', targets: ['Romance'] })
    const undoSecond = lastUndo()
    expect(genres.value).toEqual(['Romance'])

    undoFirst()
    await flushPromises()

    expect(genres.value).toEqual(['Witchy Romance', 'Romance'])

    undoSecond()
    await flushPromises()

    expect(genres.value).toEqual(['Spooky Love', 'Witchy Romance'])
  })

  it('never removes a list word that was in the box before any decision', async () => {
    const { quick, genres } = await setup(
      { genres: ['Romance', 'Witchy Romance'], tags: [] },
      {
        'PUT /api/v1/taxonomy-lists/translations': () => json({ id: 45, word: 'Witchy Romance', action: 'same', targets: ['Romance'] }),
        'DELETE /api/v1/taxonomy-lists/translations/45': () => new Response(null, { status: 204 }),
      },
    )

    await quick.decide('Witchy Romance', 'genre', { action: 'same', targets: ['Romance'] })
    expect(genres.value).toEqual(['Romance'])

    lastUndo()()
    await flushPromises()

    expect(genres.value).toEqual(['Romance', 'Witchy Romance'])
  })

  it('puts a word back in both boxes when it was in both', async () => {
    const { quick, genres, tags } = await setup(
      { genres: ['Paranormal', 'Hexes'], tags: ['Hexes', 'Witches'] },
      {
        'PUT /api/v1/taxonomy-lists/translations': () => json({ id: 50, word: 'Hexes', action: 'drop', targets: [] }),
        'DELETE /api/v1/taxonomy-lists/translations/50': () => new Response(null, { status: 204 }),
      },
    )

    await quick.decide('Hexes', 'genre', { action: 'drop' })
    expect(genres.value).toEqual(['Paranormal'])
    expect(tags.value).toEqual(['Witches'])

    lastUndo()()
    await flushPromises()

    expect(genres.value).toEqual(['Paranormal', 'Hexes'])
    expect(tags.value).toEqual(['Hexes', 'Witches'])
  })

  it('saves to the lists but leaves the boxes alone once another file is open', async () => {
    const file = { id: 1 }
    const { quick, genres, calls } = await setup(
      {},
      {
        'POST /api/v1/taxonomy-lists/words': () => {
          file.id = 2
          return json({ id: 60, name: 'Witchy Romance', kind: 'genre' })
        },
        'DELETE /api/v1/taxonomy-lists/words/60': () => new Response(null, { status: 204 }),
      },
      () => file.id,
    )

    await quick.decide('Witchy Romance', 'genre', { action: 'genre' })
    expect(genres.value).toEqual(['Paranormal', 'Witchy Romance'])

    lastUndo()()
    await flushPromises()

    expect(calls.map((call) => call.key)).toContain('DELETE /api/v1/taxonomy-lists/words/60')
    expect(genres.value).toEqual(['Paranormal', 'Witchy Romance'])
  })

  it('only lets a decision on the same file keep a shared target on undo', async () => {
    const file = { id: 1 }
    let next = 70
    const { quick, genres } = await setup(
      { genres: ['Witchy Romance'], tags: [] },
      {
        'PUT /api/v1/taxonomy-lists/translations': (body) => json({ id: next++, ...(body as object) }),
        'DELETE /api/v1/taxonomy-lists/translations/71': () => new Response(null, { status: 204 }),
      },
      () => file.id,
    )

    await quick.decide('Witchy Romance', 'genre', { action: 'same', targets: ['Romance'] })
    file.id = 2
    genres.value = ['Spooky Love']
    await quick.decide('Spooky Love', 'genre', { action: 'same', targets: ['Romance'] })
    expect(genres.value).toEqual(['Romance'])

    lastUndo()()
    await flushPromises()

    expect(genres.value).toEqual(['Spooky Love'])
  })
})

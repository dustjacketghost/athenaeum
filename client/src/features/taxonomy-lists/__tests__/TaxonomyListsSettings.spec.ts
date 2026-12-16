import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('@/lib/api', () => ({ api: vi.fn<() => unknown>() }))
const superuser = { value: true }
vi.mock('@/features/auth/composables/usePermissions', () => ({ usePermissions: () => ({ isSuperuser: superuser }) }))
vi.mock('vue-sonner', () => ({ toast: { error: vi.fn<(message: string) => void>(), success: vi.fn<(message: string) => void>() } }))

import { toast } from 'vue-sonner'
import { api } from '@/lib/api'
import TaxonomyListsSettings from '../TaxonomyListsSettings.vue'

const mockApi = vi.mocked(api)
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

const overview = {
  enabled: true,
  words: [
    { id: 1, name: 'Fantasy', kind: 'genre' },
    { id: 2, name: 'Romance', kind: 'genre' },
    { id: 3, name: 'Witches', kind: 'tag' },
  ],
  translations: [{ id: 7, word: 'Cozy Mystery', action: 'same', targets: ['Mystery', 'Cozy'] }],
  ageGroups: ['Young Adult'],
}
const waiting = {
  words: [
    { wordKey: 'cottagecore', word: 'Cottagecore', books: 4, choices: null },
    { wordKey: 'love', word: 'Love', books: 2, choices: ['Romance', 'Relationships'] },
    { wordKey: 'constructor', word: 'Constructor', books: 1, choices: null },
  ],
  total: 3,
}

type Handler = (init?: RequestInit) => Response
function route(handlers: Record<string, Handler>) {
  const calls: Array<{ key: string; body: unknown }> = []
  mockApi.mockImplementation(async (url, init) => {
    const key = `${init?.method ?? 'GET'} ${String(url)}`
    calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const handler = handlers[key]
    if (!handler) throw new Error(`unexpected ${key}`)
    return handler(init)
  })
  return calls
}

const baseHandlers: Record<string, Handler> = {
  'GET /api/v1/taxonomy-lists': () => json(overview),
  'GET /api/v1/taxonomy-lists/waiting': () => json(waiting),
  'GET /api/v1/genre-policy': () => json({ enabled: true, genres: ['Fantasy', 'Romance'], tags: ['Witches'], fromLists: true }),
}

const stubs = {
  ConfirmDialog: true,
  RouterLink: { template: '<a><slot /></a>' },
  MetadataAllowedGenresSettings: true,
  MetadataGenreBlocklistSettings: true,
}

async function mountPage(extra: Record<string, Handler> = {}) {
  const calls = route({ ...baseHandlers, ...extra })
  const wrapper = mount(TaxonomyListsSettings, { global: { stubs } })
  await flushPromises()
  return { wrapper, calls }
}

describe('TaxonomyListsSettings', () => {
  beforeEach(() => {
    mockApi.mockReset()
    superuser.value = true
    vi.mocked(toast.error).mockReset()
    vi.mocked(toast.success).mockReset()
  })

  it('shows the waiting words, both lists and the translations', async () => {
    const { wrapper } = await mountPage()

    expect(wrapper.findAll('[data-testid="taxonomy-waiting-row"]')).toHaveLength(3)
    expect(wrapper.get('[data-testid="taxonomy-list-genre"]').text()).toContain('Fantasy')
    expect(wrapper.get('[data-testid="taxonomy-list-tag"]').text()).toContain('Witches')
    expect(wrapper.get('[data-testid="taxonomy-translation-row"]').text()).toContain('Mystery + Cozy')
  })

  it('keeps the genre blocklist on the page and hides the allowed genres card while the lists are on', async () => {
    const { wrapper } = await mountPage()
    expect(wrapper.findComponent({ name: 'MetadataGenreBlocklistSettings' }).exists()).toBe(true)
    expect(wrapper.findComponent({ name: 'MetadataAllowedGenresSettings' }).exists()).toBe(false)
  })

  it('shows the allowed genres card while the lists are off', async () => {
    const { wrapper } = await mountPage({ 'GET /api/v1/taxonomy-lists': () => json({ ...overview, enabled: false }) })
    expect(wrapper.findComponent({ name: 'MetadataAllowedGenresSettings' }).exists()).toBe(true)
    expect(wrapper.findComponent({ name: 'MetadataGenreBlocklistSettings' }).exists()).toBe(true)
  })

  it('keeps the allowed genres card when the lists are off but the waiting words fail to load', async () => {
    const { wrapper } = await mountPage({
      'GET /api/v1/taxonomy-lists': () => json({ ...overview, enabled: false }),
      'GET /api/v1/taxonomy-lists/waiting': () => json({ message: 'nope' }, 500),
    })
    expect(wrapper.text()).toContain('Could not load the genre and tag lists.')
    expect(wrapper.findComponent({ name: 'MetadataAllowedGenresSettings' }).exists()).toBe(true)
  })

  it('leaves the allowed genres card out when the lists are on but the waiting words fail to load', async () => {
    const { wrapper } = await mountPage({ 'GET /api/v1/taxonomy-lists/waiting': () => json({ message: 'nope' }, 500) })
    expect(wrapper.text()).toContain('Could not load the genre and tag lists.')
    expect(wrapper.findComponent({ name: 'MetadataAllowedGenresSettings' }).exists()).toBe(false)
  })

  it('leaves the allowed genres card out when the lists overview fails to load', async () => {
    const { wrapper } = await mountPage({ 'GET /api/v1/taxonomy-lists': () => json({ message: 'nope' }, 500) })
    expect(wrapper.text()).toContain('Could not load the genre and tag lists.')
    expect(wrapper.findComponent({ name: 'MetadataAllowedGenresSettings' }).exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'MetadataGenreBlocklistSettings' }).exists()).toBe(true)
  })

  it('leaves the waiting words out for an admin who is not a superuser', async () => {
    superuser.value = false
    const { wrapper } = await mountPage()
    expect(wrapper.findAll('[data-testid="taxonomy-waiting-row"]')).toHaveLength(0)
    expect(mockApi.mock.calls.some(([url]) => String(url).includes('/waiting'))).toBe(false)
  })

  it('checks the library a page at a time, then tidies it after confirming', async () => {
    const pages = [
      { totalBooks: 300, scanned: 200, lastId: 200, done: false, booksChanged: 5, ageGroupsFilled: 2, booksLocked: 0, waitingWords: ['Cottagecore'] },
      {
        totalBooks: 300,
        scanned: 100,
        lastId: 310,
        done: true,
        booksChanged: 3,
        ageGroupsFilled: 0,
        booksLocked: 1,
        waitingWords: ['cottagecore', 'Slow Burn'],
      },
    ]
    let call = 0
    const tidy = () => json(pages[call++ % 2])
    const { wrapper, calls } = await mountPage({ 'POST /api/v1/taxonomy-lists/tidy': tidy })
    const card = wrapper.get('[data-testid="taxonomy-tidy"]')
    expect(card.get('[data-testid="taxonomy-tidy-apply"]').attributes('disabled')).toBeDefined()

    await card.get('[data-testid="taxonomy-tidy-check"]').trigger('click')
    await flushPromises()

    const tidyCalls = calls.filter((entry) => entry.key === 'POST /api/v1/taxonomy-lists/tidy')
    expect(tidyCalls.map((entry) => entry.body)).toEqual([
      { afterId: 0, apply: false },
      { afterId: 200, apply: false },
    ])
    const summary = card.get('[data-testid="taxonomy-tidy-summary"]').text()
    expect(summary).toContain('8 books would get new genres or tags.')
    expect(summary).toContain('2 books get an age group.')
    expect(summary).toContain('2 words wait for you.')
    expect(summary).toContain('1 book has a locked genre or tag field')

    await card.get('[data-testid="taxonomy-tidy-apply"]').trigger('click')
    card.findComponent({ name: 'ConfirmDialog' }).vm.$emit('confirm')
    await flushPromises()

    const applied = calls.filter((entry) => entry.key === 'POST /api/v1/taxonomy-lists/tidy').slice(2)
    expect(applied.map((entry) => entry.body)).toEqual([
      { afterId: 0, apply: true },
      { afterId: 200, apply: true },
    ])
    expect(toast.success).toHaveBeenCalledWith('Done. 8 books tidied.')
    expect(calls.filter((entry) => entry.key === 'GET /api/v1/taxonomy-lists/waiting')).toHaveLength(2)
  })

  it('makes a waiting word a tag and reports the books updated', async () => {
    const { wrapper, calls } = await mountPage({
      'POST /api/v1/taxonomy-lists/waiting/cottagecore/decision': () => json({ booksUpdated: 4, cleared: 4 }, 201),
    })

    const row = wrapper.findAll('[data-testid="taxonomy-waiting-row"]')[0]!
    const tagButton = row.findAll('button').find((button) => button.text() === 'Make tag')!
    await tagButton.trigger('click')
    await flushPromises()

    expect(calls.find((call) => call.key.startsWith('POST'))?.body).toEqual({ action: 'tag' })
    expect(toast.success).toHaveBeenCalledWith('Saved. 4 books updated.')
  })

  it('saves the picked choices of a pick-per-book word together', async () => {
    const { wrapper, calls } = await mountPage({
      'POST /api/v1/taxonomy-lists/waiting/love/decision': () => json({ booksUpdated: 2, cleared: 2 }, 201),
    })

    const row = () => wrapper.findAll('[data-testid="taxonomy-waiting-row"]')[1]!
    const choice = (name: string) =>
      row()
        .findAll('button')
        .find((button) => button.text() === `Use ${name}`)!
    expect(row().find('[data-testid="taxonomy-waiting-save"]').exists()).toBe(false)

    await choice('Romance').trigger('click')
    await choice('Relationships').trigger('click')
    expect(choice('Romance').attributes('aria-pressed')).toBe('true')
    expect(calls.some((call) => call.key.startsWith('POST'))).toBe(false)

    await row().get('[data-testid="taxonomy-waiting-save"]').trigger('click')
    await flushPromises()

    expect(calls.find((call) => call.key.startsWith('POST'))?.body).toEqual({ action: 'same', targets: ['Romance', 'Relationships'] })
  })

  it('unpicks a choice when it is pressed again', async () => {
    const { wrapper, calls } = await mountPage({
      'POST /api/v1/taxonomy-lists/waiting/love/decision': () => json({ booksUpdated: 2, cleared: 2 }, 201),
    })

    const row = () => wrapper.findAll('[data-testid="taxonomy-waiting-row"]')[1]!
    const choice = (name: string) =>
      row()
        .findAll('button')
        .find((button) => button.text() === `Use ${name}`)!
    await choice('Romance').trigger('click')
    await choice('Relationships').trigger('click')
    await choice('Romance').trigger('click')
    expect(choice('Romance').attributes('aria-pressed')).toBe('false')

    await row().get('[data-testid="taxonomy-waiting-save"]').trigger('click')
    await flushPromises()

    expect(calls.find((call) => call.key.startsWith('POST'))?.body).toEqual({ action: 'same', targets: ['Relationships'] })
  })

  it('adds searched list words to the suggested choices before saving', async () => {
    const { wrapper, calls } = await mountPage({
      'POST /api/v1/taxonomy-lists/waiting/love/decision': () => json({ booksUpdated: 2, cleared: 2 }, 201),
    })

    const row = () => wrapper.findAll('[data-testid="taxonomy-waiting-row"]')[1]!
    await row()
      .findAll('button')
      .find((button) => button.text() === 'Use Romance')!
      .trigger('click')
    await row()
      .findAll('button')
      .find((button) => button.text() === 'Same as...')!
      .trigger('click')
    const input = row().get('form input')
    await input.setValue('Witches')
    await input.trigger('keydown', { key: 'Enter' })

    expect(
      row()
        .findAll('[data-testid="taxonomy-waiting-pick"]')
        .map((pill) => pill.text()),
    ).toContain('Use Witches')

    await row().get('[data-testid="taxonomy-waiting-save"]').trigger('click')
    await flushPromises()

    expect(calls.find((call) => call.key.startsWith('POST'))?.body).toEqual({ action: 'same', targets: ['Romance', 'Witches'] })
  })

  it('adds a genre and shows the server reason when a word is refused', async () => {
    const { wrapper, calls } = await mountPage({
      'POST /api/v1/taxonomy-lists/words': () => json({ message: 'That word is already on a list' }, 409),
    })

    const list = wrapper.get('[data-testid="taxonomy-list-genre"]')
    await list.get('form input').setValue('Witches')
    await list.get('form').trigger('submit')
    await flushPromises()

    expect(calls.find((call) => call.key === 'POST /api/v1/taxonomy-lists/words')?.body).toEqual({ name: 'Witches', kind: 'genre' })
    expect(toast.error).toHaveBeenCalledWith('That word is already on a list')
  })

  it('moves a word to the other list', async () => {
    const { wrapper, calls } = await mountPage({
      'PATCH /api/v1/taxonomy-lists/words/3': () => json({ id: 3, name: 'Witches', kind: 'genre' }),
    })

    await wrapper.get('[data-testid="taxonomy-list-tag"] button[aria-label="Move to genres: Witches"]').trigger('click')
    await flushPromises()

    expect(calls.find((call) => call.key.startsWith('PATCH'))?.body).toEqual({ kind: 'genre' })
    expect(wrapper.get('[data-testid="taxonomy-list-genre"]').text()).toContain('Witches')
  })
})

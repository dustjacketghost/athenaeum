import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'

vi.mock('@/lib/api', () => ({ api: vi.fn<() => unknown>() }))
vi.mock('@/features/auth/composables/usePermissions', () => ({ usePermissions: () => ({ isSuperuser: ref(true) }) }))
vi.mock('vue-sonner', () => ({ toast: { error: vi.fn<(message: string) => void>(), success: vi.fn<(message: string) => void>() } }))

import { toast } from 'vue-sonner'
import { api } from '@/lib/api'
import AgeGroupsSettings from '../AgeGroupsSettings.vue'

const mockApi = vi.mocked(api)
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

const groups = [
  { id: 1, name: 'Middle Grade', ages: 'Ages 8 to 12', icon: 'solar:backpack-linear', position: 0, bookCount: 3 },
  { id: 2, name: 'Young Adult', ages: null, icon: null, position: 1, bookCount: 0 },
]
const preview = (books: number, extra: Record<string, unknown> = {}) => ({
  groups: [{ ageGroupId: 1, name: 'Middle Grade', books }],
  conflicts: 0,
  alreadySet: 0,
  genreCleanup: 0,
  keptGenres: [],
  ...extra,
})

function route(handlers: Record<string, () => Response>) {
  mockApi.mockImplementation(async (url, init) => {
    const key = `${init?.method ?? 'GET'} ${String(url)}`
    const handler = handlers[key]
    if (!handler) throw new Error(`unexpected ${key}`)
    return handler()
  })
}

const stubs = {
  Tooltip: { template: '<div><slot /></div>' },
  TooltipTrigger: { template: '<div><slot /></div>' },
  TooltipContent: true,
  ConfirmDialog: true,
}

describe('AgeGroupsSettings', () => {
  beforeEach(() => {
    mockApi.mockReset()
    vi.mocked(toast.error).mockReset()
  })

  it('lets the move run when only genre cleanup is left, and lists genres kept for restrictions', async () => {
    route({
      'GET /api/v1/age-groups?counts=true': () => json(groups),
      'GET /api/v1/age-groups/from-genres': () => json(preview(0, { genreCleanup: 4, keptGenres: ['Adult'] })),
    })
    const wrapper = mount(AgeGroupsSettings, { global: { stubs } })
    await flushPromises()

    expect(wrapper.get('[data-testid="age-group-move-button"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.get('[data-testid="age-group-kept-genres"]').text()).toContain('Adult')
  })

  it('refreshes the move preview after adding an age group', async () => {
    let previews = 0
    route({
      'GET /api/v1/age-groups?counts=true': () => json(groups),
      'GET /api/v1/age-groups/from-genres': () => json(preview(previews++ === 0 ? 0 : 5)),
      'POST /api/v1/age-groups': () => json({ id: 3, name: 'Adult', ages: null, icon: null, position: 2 }, 201),
    })
    const wrapper = mount(AgeGroupsSettings, { global: { stubs } })
    await flushPromises()
    expect(wrapper.get('[data-testid="age-group-move-button"]').attributes('disabled')).toBeDefined()

    await wrapper.get('form input').setValue('Adult')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('[data-testid="age-group-move-button"]').attributes('disabled')).toBeUndefined()
  })

  it('says when the move preview could not load, and tries again on request', async () => {
    let previews = 0
    route({
      'GET /api/v1/age-groups?counts=true': () => json(groups),
      'GET /api/v1/age-groups/from-genres': () => (previews++ === 0 ? json({ message: 'down' }, 500) : json(preview(2))),
    })
    const wrapper = mount(AgeGroupsSettings, { global: { stubs } })
    await flushPromises()

    const failed = wrapper.get('[data-testid="age-group-move-failed"]')
    await failed.get('button').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid="age-group-move-failed"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="age-group-move-button"]').attributes('disabled')).toBeUndefined()
  })
})

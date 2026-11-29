import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import type { AuthUser } from '@bookorbit/types'
import { activateI18nLocale } from '@/i18n'
import { currentCardHoverStyle } from '@/features/book/lib/card-hover-style'
import CardHoverStyleSetting from '../CardHoverStyleSetting.vue'

const mocks = vi.hoisted(() => ({
  api: vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(),
  user: null as unknown as import('vue').Ref<AuthUser | null>,
}))

vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: mocks.user }) }))
vi.mock('@/lib/api', () => ({ api: mocks.api }))
vi.mock('vue-sonner', () => ({ toast: { error: vi.fn<(message: string) => void>() } }))

beforeAll(() => {
  activateI18nLocale('en')
})

beforeEach(() => {
  mocks.user = ref({ id: 1, settings: {} } as AuthUser)
  mocks.api.mockReset()
  mocks.api.mockResolvedValue(new Response(null, { status: 200 }))
})

afterEach(() => {
  currentCardHoverStyle.value = 'dock'
})

describe('CardHoverStyleSetting', () => {
  it('saves the classic style and switches every book card to it', async () => {
    const wrapper = mount(CardHoverStyleSetting)
    expect(wrapper.get('[data-style="dock"]').attributes('aria-pressed')).toBe('true')

    await wrapper.get('[data-style="classic"]').trigger('click')
    await flushPromises()

    const [url, init] = mocks.api.mock.calls[0]!
    expect(url).toBe('/api/v1/users/me/settings')
    expect(JSON.parse(String(init?.body))).toEqual({ settings: { cardHoverStyle: 'classic' } })
    expect(mocks.user.value?.settings.cardHoverStyle).toBe('classic')
    expect(currentCardHoverStyle.value).toBe('classic')
    expect(wrapper.get('[data-style="classic"]').attributes('aria-pressed')).toBe('true')
  })

  it('keeps the style when saving fails', async () => {
    mocks.api.mockResolvedValue(new Response(null, { status: 500 }))
    const wrapper = mount(CardHoverStyleSetting)
    await wrapper.get('[data-style="classic"]').trigger('click')
    await flushPromises()
    expect(currentCardHoverStyle.value).toBe('dock')
  })
})

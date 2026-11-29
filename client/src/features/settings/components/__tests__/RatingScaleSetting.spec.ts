import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import type { AuthUser } from '@bookorbit/types'
import { activateI18nLocale } from '@/i18n'
import { currentRatingScale } from '@/features/book/lib/rating-scale'
import RatingScaleSetting from '../RatingScaleSetting.vue'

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
  currentRatingScale.value = 'five'
})

describe('RatingScaleSetting', () => {
  it('saves the ten-point scale and switches every rating widget to it', async () => {
    const wrapper = mount(RatingScaleSetting)
    expect(wrapper.get('[data-scale="five"]').attributes('aria-pressed')).toBe('true')

    await wrapper.get('[data-scale="ten"]').trigger('click')
    await flushPromises()

    const [url, init] = mocks.api.mock.calls[0]!
    expect(url).toBe('/api/v1/users/me/settings')
    expect(JSON.parse(String(init?.body))).toEqual({ settings: { ratingScale: 'ten' } })
    expect(mocks.user.value?.settings.ratingScale).toBe('ten')
    expect(currentRatingScale.value).toBe('ten')
    expect(wrapper.get('[data-scale="ten"]').attributes('aria-pressed')).toBe('true')
  })

  it('keeps the scale when saving fails', async () => {
    mocks.api.mockResolvedValue(new Response(null, { status: 500 }))
    const wrapper = mount(RatingScaleSetting)
    await wrapper.get('[data-scale="ten"]').trigger('click')
    await flushPromises()
    expect(currentRatingScale.value).toBe('five')
  })
})

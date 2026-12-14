import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('@/lib/api', () => ({ api: vi.fn<() => unknown>() }))

import AppearanceAgeGroupSettings from '../components/AppearanceAgeGroupSettings.vue'
import { useAgeGroupDisplay } from '../composables/useAgeGroupDisplay'

describe('AppearanceAgeGroupSettings', () => {
  it('saves the genre pill choice apart from the age group badge', async () => {
    const { badgeMode, genreMode } = useAgeGroupDisplay()
    badgeMode.value = 'both'
    genreMode.value = 'both'
    const wrapper = mount(AppearanceAgeGroupSettings, { global: { stubs: { RouterLink: true } } })

    await wrapper.get('[data-testid="genre-pill-mode-icon"]').trigger('click')

    expect(genreMode.value).toBe('icon')
    expect(badgeMode.value).toBe('both')
    expect(wrapper.get('[data-testid="genre-pill-mode-icon"]').attributes('aria-pressed')).toBe('true')
    await vi.waitFor(() => expect(localStorage.getItem('genrePillMode')).toBe('"icon"'))
  })
})

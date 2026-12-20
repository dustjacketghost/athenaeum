import { flushPromises, mount } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

import * as api from '../api/scene-skip.api'
import SceneSkipRuleCard from '../components/SceneSkipRuleCard.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
const toast = vi.hoisted(() => ({ success: vi.fn<(message: string) => void>(), error: vi.fn<(message: string) => void>() }))
vi.mock('vue-sonner', () => ({ toast }))
vi.mock('../api/scene-skip.api', () => ({
  fetchSceneSkipRule: vi.fn<typeof api.fetchSceneSkipRule>(),
  saveSceneSkipRule: vi.fn<typeof api.saveSceneSkipRule>(),
}))

const groups = ref([
  { id: 1, name: 'Middle Grade' },
  { id: 2, name: 'Young Adult' },
])
vi.mock('@/features/age-groups/composables/useAgeGroups', () => ({
  useAgeGroups: () => ({ ageGroups: computed(() => groups.value), ensureLoaded: () => Promise.resolve() }),
}))

const rule = { limited: true, ageGroupIds: [2], includeNoAgeGroup: false, words: ['Romance'] }

describe('SceneSkipRuleCard', () => {
  afterEach(() => vi.resetAllMocks())

  it('shows the saved rule and saves a changed one', async () => {
    vi.mocked(api.fetchSceneSkipRule).mockResolvedValue(rule)
    vi.mocked(api.saveSceneSkipRule).mockImplementation((next) => Promise.resolve(next))
    const wrapper = mount(SceneSkipRuleCard)
    await flushPromises()
    const boxes = wrapper.findAll('input[type="checkbox"]')
    expect((boxes[0].element as HTMLInputElement).checked).toBe(false)
    expect((boxes[1].element as HTMLInputElement).checked).toBe(true)
    const save = wrapper.find('[data-testid="scene-skip-rule-save"]')
    expect(save.attributes('disabled')).toBeDefined()
    await boxes[0].trigger('change')
    await wrapper.find('[data-testid="scene-skip-rule-no-age"]').setValue(true)
    expect(save.attributes('disabled')).toBeUndefined()
    await save.trigger('click')
    await flushPromises()
    expect(api.saveSceneSkipRule).toHaveBeenCalledWith({ ...rule, ageGroupIds: [2, 1], includeNoAgeGroup: true })
    expect(toast.success).toHaveBeenCalled()
  })

  it('offers a retry when the rule cannot load', async () => {
    vi.mocked(api.fetchSceneSkipRule).mockRejectedValueOnce(new Error('down')).mockResolvedValue(rule)
    const wrapper = mount(SceneSkipRuleCard)
    await flushPromises()
    expect(wrapper.text()).toContain('sceneSkip.rule.loadFailed')
    await wrapper.find('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="scene-skip-rule-save"]').exists()).toBe(true)
  })

  it('reports a failed save', async () => {
    vi.mocked(api.fetchSceneSkipRule).mockResolvedValue(rule)
    vi.mocked(api.saveSceneSkipRule).mockRejectedValue(new Error('nope'))
    const wrapper = mount(SceneSkipRuleCard)
    await flushPromises()
    await wrapper.findAll('input[type="checkbox"]')[0].trigger('change')
    await wrapper.find('[data-testid="scene-skip-rule-save"]').trigger('click')
    await flushPromises()
    expect(toast.error).toHaveBeenCalledWith('nope')
  })
})

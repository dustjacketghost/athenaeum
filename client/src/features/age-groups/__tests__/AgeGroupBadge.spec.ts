import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('@/lib/api', () => ({ api: vi.fn<() => unknown>() }))

import AgeGroupBadge from '../components/AgeGroupBadge.vue'
import AgeGroupPicker from '../components/AgeGroupPicker.vue'
import { useAgeGroups } from '../composables/useAgeGroups'

const passthrough = { template: '<div><slot /></div>' }
const stubs = { Tooltip: passthrough, TooltipTrigger: passthrough, TooltipContent: passthrough }

describe('age group badge and picker', () => {
  beforeEach(() => {
    useAgeGroups().setGroups([
      { id: 1, name: 'Middle Grade', ages: 'Ages 8 to 12', icon: 'tabler:lego-filled', position: 0 },
      { id: 2, name: 'Young Adult', ages: 'Ages 12 to 18', icon: 'tabler:device-gamepad-2-filled', position: 1 },
    ])
  })

  it('shows the name, icon and theme colour slot, with the ages for hover', () => {
    const wrapper = mount(AgeGroupBadge, { props: { ageGroupId: 2 }, global: { stubs } })
    const badge = wrapper.get('[data-testid="age-group-badge"]')

    expect(badge.text()).toContain('Young Adult')
    expect(badge.classes()).toContain('age-tint-1')
    expect(badge.find('svg').exists()).toBe(true)
    expect(badge.attributes('aria-label')).toBe('Young Adult: Ages 12 to 18')
  })

  it('shows only the icon or only the text when asked', () => {
    const iconOnly = mount(AgeGroupBadge, { props: { ageGroupId: 1, mode: 'icon' }, global: { stubs } })
    expect(iconOnly.get('[data-testid="age-group-badge"]').text()).not.toContain('Middle Grade')
    expect(iconOnly.find('svg').exists()).toBe(true)

    const textOnly = mount(AgeGroupBadge, { props: { ageGroupId: 1, mode: 'text' }, global: { stubs } })
    expect(textOnly.text()).toContain('Middle Grade')
    expect(textOnly.find('svg').exists()).toBe(false)
  })

  it('falls back to the name when the icon has no drawing, and is only focusable with a tooltip', () => {
    useAgeGroups().setGroups([{ id: 1, name: 'Middle Grade', ages: null, icon: 'solar:does-not-exist', position: 0 }])
    const badge = mount(AgeGroupBadge, { props: { ageGroupId: 1, mode: 'icon' }, global: { stubs } }).get('[data-testid="age-group-badge"]')
    expect(badge.text()).toContain('Middle Grade')
    expect(badge.attributes('tabindex')).toBe('0')

    const inPicker = mount(AgeGroupBadge, { props: { ageGroupId: 1, tooltip: false }, global: { stubs } })
    expect(inPicker.get('[data-testid="age-group-badge"]').attributes('tabindex')).toBeUndefined()
  })

  it('renders nothing for an unknown age group', () => {
    const wrapper = mount(AgeGroupBadge, { props: { ageGroupId: 99 }, global: { stubs } })
    expect(wrapper.find('[data-testid="age-group-badge"]').exists()).toBe(false)
  })

  it('picks and clears an age group', async () => {
    const wrapper = mount(AgeGroupPicker, { props: { modelValue: 1 }, global: { stubs } })
    const radios = wrapper.findAll('[role="radio"]')
    expect(radios).toHaveLength(3)
    expect(radios[0]!.attributes('aria-checked')).toBe('true')

    await radios[1]!.trigger('click')
    await radios[2]!.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[2], [null]])
  })

  it('keeps one tab stop and moves the choice with the arrow keys', async () => {
    const wrapper = mount(AgeGroupPicker, { props: { modelValue: 1 }, global: { stubs }, attachTo: document.body })
    const radios = wrapper.findAll('[role="radio"]')
    expect(radios.map((radio) => radio.attributes('tabindex'))).toEqual(['0', '-1', '-1'])

    await radios[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.emitted('update:modelValue')).toEqual([[2]])
    wrapper.unmount()
  })
})

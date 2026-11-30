import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { BookRequestItem } from '@bookorbit/types'

import RequestTrackingStatusSelect from '../RequestTrackingStatusSelect.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key) }),
}))

function request(overrides: Partial<BookRequestItem> = {}): BookRequestItem {
  return { id: 1, title: 'Hard Eight', mediaKind: 'audiobook', trackingStatus: null, trackingStatusAuto: false, ...overrides } as BookRequestItem
}

describe('RequestTrackingStatusSelect', () => {
  it('fork: offers Grabbed and sends it as a hand-set choice', async () => {
    const wrapper = mount(RequestTrackingStatusSelect, { props: { request: request(), editable: true, busy: false } })

    const select = wrapper.get('select')
    expect(select.findAll('option').map((option) => option.attributes('value'))).toContain('grabbed')
    await select.setValue('grabbed')

    expect(wrapper.emitted('change')?.[0]?.[1]).toBe('grabbed')
  })

  it('fork: shows a grabbed request in the success colour', () => {
    const wrapper = mount(RequestTrackingStatusSelect, { props: { request: request({ trackingStatus: 'grabbed' }), editable: false, busy: false } })

    expect(wrapper.text()).toContain('bookRequests.trackingStatus.grabbed')
    expect(wrapper.html()).toContain('text-success')
  })

  it('fork: an automatic status shows just its name, with a sparkle and a hover note instead of "(automatic)"', () => {
    const auto = request({ trackingStatus: 'not_yet_released', trackingStatusAuto: true })
    const wrapper = mount(RequestTrackingStatusSelect, { props: { request: auto, editable: true, busy: false } })

    const select = wrapper.get('select')
    expect(select.get('option[value="auto"]').text()).toBe('bookRequests.trackingStatus.not_yet_released')
    expect(select.attributes('title')).toBe('bookRequests.trackingStatus.autoHint')
    expect(wrapper.html()).toContain('lucide-sparkles')
    expect(wrapper.text()).not.toContain('autoWith')
    expect(select.findAll('optgroup').map((group) => group.attributes('label'))).toEqual([
      'bookRequests.trackingStatus.groupAuto',
      'bookRequests.trackingStatus.groupManual',
    ])
  })

  it('fork: a hand-set status keeps the dot and has no automatic note', () => {
    const wrapper = mount(RequestTrackingStatusSelect, {
      props: { request: request({ trackingStatus: 'missing' }), editable: true, busy: false },
    })

    expect(wrapper.get('select').attributes('title')).toBeUndefined()
    expect(wrapper.html()).not.toContain('lucide-sparkles')
  })

  it('fork: the read-only pill marks an automatic status the same way', () => {
    const auto = request({ trackingStatus: 'missing', trackingStatusAuto: true })
    const wrapper = mount(RequestTrackingStatusSelect, { props: { request: auto, editable: false, busy: false } })

    expect(wrapper.html()).toContain('lucide-sparkles')
    expect(wrapper.text()).toContain('bookRequests.trackingStatus.autoHint')
  })

  it('fork: the pill colour sits on the wrapper, so the sparkle, dot and arrow share the text colour in solid themes', () => {
    const auto = request({ trackingStatus: 'not_yet_released', trackingStatusAuto: true })
    const wrapper = mount(RequestTrackingStatusSelect, { props: { request: auto, editable: true, busy: false } })

    const pill = wrapper.get('span.rounded-full.border')
    expect(pill.classes()).toEqual(expect.arrayContaining(['bg-info/10', 'text-info']))
    expect(wrapper.get('select').classes()).toEqual(expect.arrayContaining(['bg-transparent', 'text-inherit']))
    expect(pill.get('svg.lucide-sparkles').classes()).not.toContain('text-info')
  })
})

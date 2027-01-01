import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { BookExplicitInfo } from '@bookorbit/types'
import ExplicitReviewPanel from '../ExplicitReviewPanel.vue'

function mountPanel(info: BookExplicitInfo, saving = false) {
  return mount(ExplicitReviewPanel, { props: { info, saving } })
}

describe('ExplicitReviewPanel', () => {
  it("gives Romance.io's spice level as the reason, ready to review at once", async () => {
    const wrapper = mountPanel({ explicit: true, source: 'romance_io', updatedAt: null, romanceIo: { level: 4, label: 'Explicit open door' } })
    expect(wrapper.text()).toContain('Marked explicit by Romance.io')
    expect(wrapper.text()).toContain('Spice 4/5: Explicit open door')
    const [keep, remove] = wrapper.findAll('button')
    await keep.trigger('click')
    await remove.trigger('click')
    expect(wrapper.emitted()).toMatchObject({ keep: [[]], remove: [[]] })
  })

  it('holds both buttons while a choice saves', () => {
    const wrapper = mountPanel({ explicit: true, source: 'romance_io', updatedAt: null, romanceIo: null }, true)
    for (const button of wrapper.findAll('button')) expect(button.attributes('disabled')).toBeDefined()
  })
})

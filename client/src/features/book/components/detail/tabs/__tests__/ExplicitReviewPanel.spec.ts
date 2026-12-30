import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { BookExplicitInfo } from '@bookorbit/types'
import ExplicitReviewPanel from '../ExplicitReviewPanel.vue'

function mountPanel(info: BookExplicitInfo) {
  return mount(ExplicitReviewPanel, { props: { bookId: 3, info, passages: null, saving: false, failed: false } })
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

  it('waits for the scenes before a Scene skip flag can be reviewed', () => {
    const wrapper = mountPanel({ explicit: true, source: 'scene_skip', updatedAt: null, romanceIo: null })
    expect(wrapper.text()).toContain('Marked explicit by Scene skip')
    expect(wrapper.get('button').attributes('disabled')).toBeDefined()
  })
})

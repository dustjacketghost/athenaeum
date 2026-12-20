import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import BlockResize from '../BlockResize.vue'

function mountResize(span: number, max = 9) {
  return mount(BlockResize, { props: { name: 'Streak', span, max } })
}

describe('BlockResize', () => {
  it('steps the width with the arrow keys', async () => {
    const wrapper = mountResize(3)

    await wrapper.trigger('keydown', { key: 'ArrowRight' })
    await wrapper.trigger('keydown', { key: 'ArrowLeft' })

    expect(wrapper.emitted('resize')).toEqual([[4], [2]])
  })

  it('stops at the narrowest and widest sizes', async () => {
    const narrow = mountResize(2)
    await narrow.trigger('keydown', { key: 'ArrowLeft' })
    await narrow.trigger('keydown', { key: 'End' })
    expect(narrow.emitted('resize')).toEqual([[9]])

    const wide = mountResize(9)
    await wide.trigger('keydown', { key: 'ArrowRight' })
    await wide.trigger('keydown', { key: 'Home' })
    expect(wide.emitted('resize')).toEqual([[2]])
  })

  it('reports its size', () => {
    const wrapper = mountResize(4)

    expect(wrapper.attributes()).toMatchObject({ role: 'separator', 'aria-valuenow': '4', 'aria-valuemin': '2', 'aria-valuemax': '9' })
  })
})

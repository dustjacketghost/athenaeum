import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BookDockFormatFilter from '../BookDockFormatFilter.vue'

const formats = [
  { format: 'm4b', count: 3038, sizeBytes: 2048 },
  { format: 'epub', count: 75, sizeBytes: 1024 },
]

describe('BookDockFormatFilter', () => {
  it('shows each type with its count, marks the picked ones and says which was clicked', async () => {
    const wrapper = mount(BookDockFormatFilter, { props: { formats, active: ['epub'] } })
    const m4b = wrapper.get('[data-testid="book-dock-format-m4b"]')

    expect(m4b.text()).toContain('3,038')
    expect(m4b.attributes('aria-pressed')).toBe('false')
    expect(wrapper.get('[data-testid="book-dock-format-epub"]').attributes('aria-pressed')).toBe('true')
    await m4b.trigger('click')
    expect(wrapper.emitted('toggle')).toEqual([['m4b']])
  })

  it('keeps a picked type the dock has none of, so it can be turned off', () => {
    const wrapper = mount(BookDockFormatFilter, { props: { formats, active: ['pdf'] } })
    expect(wrapper.get('[data-testid="book-dock-format-pdf"]').attributes('aria-pressed')).toBe('true')
  })
})

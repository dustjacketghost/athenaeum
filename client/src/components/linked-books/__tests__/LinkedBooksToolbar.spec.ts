import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import LinkedBooksToolbar from '../LinkedBooksToolbar.vue'

const props = {
  site: 'Example',
  tabs: [
    { value: 'review', label: 'Needs a look' },
    { value: 'linked', label: 'Linked' },
    { value: 'ignored', label: 'Ignored' },
  ],
  view: 'review',
  search: '',
  counts: { review: 2, linked: 1200, ignored: 0 },
}

describe('LinkedBooksToolbar', () => {
  it('shows every tab it is given with its count, and says which one was picked', async () => {
    const wrapper = mount(LinkedBooksToolbar, { props })
    const tabs = wrapper.findAll('[role="tab"]')

    expect(tabs.map((tab) => tab.text().replace(/\s+/g, ' '))).toEqual(['Needs a look 2', 'Linked 1,200', 'Ignored 0'])
    await tabs[2]!.trigger('click')
    expect(wrapper.emitted('update:view')).toEqual([['ignored']])
  })

  it('names the site only when asked, and always for screen readers', async () => {
    const wrapper = mount(LinkedBooksToolbar, { props })
    expect(wrapper.find('p').exists()).toBe(false)
    expect(wrapper.find('[role="tablist"]').attributes('aria-label')).toBe('Example links')

    await wrapper.setProps({ showSite: true })
    expect(wrapper.find('p').text()).toBe('Example')
  })

  it('leaves out search and filters while there are no books at all', () => {
    const slots = { filter: '<button>Filter</button>' }
    expect(mount(LinkedBooksToolbar, { props, slots }).text()).toContain('Filter')

    const empty = mount(LinkedBooksToolbar, { props: { ...props, counts: { review: 0, linked: 0, ignored: 0 } }, slots })
    expect(empty.find('input').exists()).toBe(false)
    expect(empty.text()).not.toContain('Filter')
  })
})

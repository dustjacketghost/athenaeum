import { describe, expect, it } from 'vitest'
import { mount, RouterLinkStub } from '@vue/test-utils'
import BookTaxonomyPill from '../BookTaxonomyPill.vue'

function mountPill(props: InstanceType<typeof BookTaxonomyPill>['$props']) {
  return mount(BookTaxonomyPill, { props, global: { stubs: { RouterLink: RouterLinkStub } } })
}

describe('BookTaxonomyPill', () => {
  it('links a genre with an id to its page', () => {
    const wrapper = mountPill({ kind: 'genre', name: 'Fantasy', id: 31 })

    const link = wrapper.getComponent(RouterLinkStub)
    expect(link.props('to')).toEqual({ name: 'genre-detail', params: { id: 31 } })
    expect(link.text()).toBe('Fantasy')
    expect(link.classes()).toEqual(expect.arrayContaining(['book-taxonomy-pill', 'is-link', 'chip-genre']))
  })

  it('prefixes a tag with # and links it to the tag page', () => {
    const wrapper = mountPill({ kind: 'tag', name: 'favorites', id: 4 })

    const link = wrapper.getComponent(RouterLinkStub)
    expect(link.props('to')).toEqual({ name: 'tag-detail', params: { id: 4 } })
    expect(link.text()).toBe('#favorites')
    expect(link.classes()).toEqual(expect.arrayContaining(['chip-tag', 'border']))
  })

  it('stays plain text without an id', () => {
    const wrapper = mountPill({ kind: 'genre', name: 'Fantasy' })

    expect(wrapper.findComponent(RouterLinkStub).exists()).toBe(false)
    expect(wrapper.element.tagName).toBe('SPAN')
    expect(wrapper.classes()).not.toContain('is-link')
  })

  it('tells its container when it is followed, so a popover holding it can close', async () => {
    const wrapper = mountPill({ kind: 'genre', name: 'Fantasy', id: 31 })

    await wrapper.getComponent(RouterLinkStub).trigger('click')

    expect(wrapper.emitted('navigate')).toHaveLength(1)
  })

  it('shows a genre with its picked icon, or only the icon with the name for hover', () => {
    const both = mountPill({ kind: 'genre', name: 'Paranormal Romance', mode: 'both', large: true })
    expect(both.find('svg').exists()).toBe(true)
    expect(both.text()).toBe('Paranormal Romance')
    expect(both.classes()).toContain('is-large')

    const iconOnly = mountPill({ kind: 'genre', name: 'Fantasy', id: 31, mode: 'icon' })
    const link = iconOnly.getComponent(RouterLinkStub)
    expect(link.text()).toBe('')
    expect(link.attributes('aria-label')).toBe('Fantasy')
    expect(link.attributes('title')).toBe('Fantasy')
  })

  it('gives a genre with no picked icon the shared genre icon, and never puts icons on tags', () => {
    const unknown = mountPill({ kind: 'genre', name: 'Westerns', mode: 'icon' })
    expect(unknown.find('svg').exists()).toBe(true)
    expect(unknown.attributes('role')).toBe('img')

    const tag = mountPill({ kind: 'tag', name: 'Witches', mode: 'icon', large: true })
    expect(tag.find('svg').exists()).toBe(false)
    expect(tag.text()).toBe('Witches')
  })
})

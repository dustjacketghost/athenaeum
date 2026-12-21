import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import type { BookDetailsLayout, EditMetadataLayout } from '@/composables/useDisplaySettings'
import BookDetailsLayoutPreview from '../components/book-pages-preview/BookDetailsLayoutPreview.vue'
import EditMetadataLayoutPreview from '../components/book-pages-preview/EditMetadataLayoutPreview.vue'

function previewOf(wrapper: ReturnType<typeof mount>) {
  return wrapper.get('[data-testid="layout-preview"]')
}

describe('BookDetailsLayoutPreview', () => {
  it.each<BookDetailsLayout>(['original', 'spread', 'cinematic'])('draws the %s layout with a readable label', (layout) => {
    const wrapper = mount(BookDetailsLayoutPreview, { props: { layout } })
    const svg = previewOf(wrapper)
    expect(svg.attributes('data-layout')).toBe(layout)
    expect(svg.attributes('role')).toBe('img')
    expect(svg.attributes('aria-label')).toMatch(/^Preview of the .+ layout$/)
  })

  it('redraws when the layout changes', async () => {
    const wrapper = mount(BookDetailsLayoutPreview, { props: { layout: 'original' } })
    await wrapper.setProps({ layout: 'cinematic' })
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(previewOf(wrapper).attributes('data-layout')).toBe('cinematic')
  })
})

describe('EditMetadataLayoutPreview', () => {
  it.each<[EditMetadataLayout, BookDetailsLayout, string]>([
    ['original', 'original', 'original'],
    ['sheet', 'spread', 'sheet'],
    ['details', 'spread', 'details-spread'],
    ['details', 'cinematic', 'details-cinematic'],
  ])('shows %s editing with %s details as %s', (layout, detailsLayout, expected) => {
    const wrapper = mount(EditMetadataLayoutPreview, { props: { layout, detailsLayout } })
    expect(previewOf(wrapper).attributes('data-layout')).toBe(expected)
    expect(wrapper.find('[data-testid="edit-metadata-layout-preview-note"]').exists()).toBe(false)
  })

  it('flags that editing on the Details page needs Book spread or Cinematic', () => {
    const wrapper = mount(EditMetadataLayoutPreview, { props: { layout: 'details', detailsLayout: 'original' } })
    expect(wrapper.get('[data-testid="edit-metadata-layout-preview-note"]').text()).toBe('Needs Book spread or Cinematic')
    expect(previewOf(wrapper).classes()).toContain('opacity-35')
  })

  it.each<[EditMetadataLayout, BookDetailsLayout, boolean]>([
    ['original', 'original', false],
    ['original', 'cinematic', true],
    ['sheet', 'original', false],
    ['sheet', 'spread', true],
  ])('opens %s editing from the Editing switch on the Details tab with %s details: %s', (layout, detailsLayout, folded) => {
    const wrapper = mount(EditMetadataLayoutPreview, { props: { layout, detailsLayout } })
    expect(wrapper.find('[data-testid="sketch-editing-switch"]').exists()).toBe(folded)
  })

  it('only gives the editing marks to the Details page layouts', () => {
    const sheet = mount(EditMetadataLayoutPreview, { props: { layout: 'sheet', detailsLayout: 'spread' } })
    const inPlace = mount(EditMetadataLayoutPreview, { props: { layout: 'details', detailsLayout: 'spread' } })
    expect(sheet.find('line[stroke-dasharray]').exists()).toBe(false)
    expect(sheet.html()).not.toContain('editing=')
    expect(inPlace.find('line[stroke-dasharray]').exists()).toBe(true)
  })
})

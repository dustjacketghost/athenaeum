import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import BookPagesLayoutPicker from '../BookPagesLayoutPicker.vue'
import { useDisplaySettings } from '@/composables/useDisplaySettings'

const { bookDetailsLayout, editMetadataLayout } = useDisplaySettings()

afterEach(() => {
  bookDetailsLayout.value = 'original'
  editMetadataLayout.value = 'original'
})

describe('BookPagesLayoutPicker', () => {
  it('switches the book details layout', async () => {
    const wrapper = mount(BookPagesLayoutPicker, { props: { kind: 'bookDetailsLayout' } })
    expect(wrapper.findAll('button').map((button) => button.attributes('data-option'))).toEqual(['original', 'spread', 'cinematic'])

    await wrapper.get('[data-option="cinematic"]').trigger('click')
    expect(bookDetailsLayout.value).toBe('cinematic')
    expect(wrapper.get('[data-option="cinematic"]').attributes('aria-pressed')).toBe('true')
  })

  it('switches the Edit Metadata layout', async () => {
    const wrapper = mount(BookPagesLayoutPicker, { props: { kind: 'editMetadataLayout' } })
    await wrapper.get('[data-option="details"]').trigger('click')
    expect(editMetadataLayout.value).toBe('details')
    expect(bookDetailsLayout.value).toBe('original')
  })
})

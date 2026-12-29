import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import type { BookDetailsLayout, EditMetadataLayout } from '@bookorbit/types'
import { useDisplaySettings } from '@/composables/useDisplaySettings'
import { i18n } from '@/i18n'
import BookDetailTabs from '../BookDetailTabs.vue'

vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => ({ query: { tab: 'edit' } }),
  useRouter: () => ({ push: vi.fn<() => void>() }),
}))

function mountTabs(props: { hasChapters?: boolean; chaptersProtected?: boolean }) {
  return mount(BookDetailTabs, { props: { bookId: 7, canEditMetadata: true, ...props }, global: { plugins: [i18n] } })
}

describe('BookDetailTabs chapter lock', () => {
  it('shows one lock, on the Chapters tab, while the chapters are protected', () => {
    const wrapper = mountTabs({ hasChapters: true, chaptersProtected: true })
    const locks = wrapper.findAll('[data-testid="chapters-tab-lock"]')

    expect(locks).toHaveLength(1)
    expect(locks[0]!.element.closest('button')?.textContent).toContain('Chapters')
    expect(locks[0]!.text()).toBe('Protected')
    expect(locks[0]!.attributes('title')).toBe('Rescans and metadata refreshes leave these chapters alone.')
  })

  it('shows no lock while the chapters are unprotected', () => {
    const wrapper = mountTabs({ hasChapters: true, chaptersProtected: false })

    expect(wrapper.text()).toContain('Chapters')
    expect(wrapper.find('[data-testid="chapters-tab-lock"]').exists()).toBe(false)
  })
})

describe('BookDetailTabs Edit Metadata tab', () => {
  const { bookDetailsLayout, editMetadataLayout } = useDisplaySettings()

  afterEach(() => {
    bookDetailsLayout.value = 'original'
    editMetadataLayout.value = 'original'
  })

  const detailsLayouts: BookDetailsLayout[] = ['original', 'spread', 'cinematic']
  const combinations = (['original', 'sheet', 'details'] as EditMetadataLayout[]).flatMap((edit) =>
    detailsLayouts.map((details) => [edit, details, edit !== 'details'] as const),
  )

  it.each(combinations)('with %s editing and %s details, shows the tab: %s', (edit, details, shown) => {
    editMetadataLayout.value = edit
    bookDetailsLayout.value = details
    const wrapper = mountTabs({})

    expect(wrapper.text().includes('Edit Metadata')).toBe(shown)
    expect(wrapper.get('button.border-primary').text()).toBe(shown ? 'Edit Metadata' : 'Details')
  })
})

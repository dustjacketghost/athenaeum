import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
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

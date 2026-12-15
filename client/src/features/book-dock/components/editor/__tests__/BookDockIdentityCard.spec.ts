import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount } from '@vue/test-utils'
import type { BookDockFile } from '@bookorbit/types'
import { i18n } from '@/i18n'
import BookDockIdentityCard from '../BookDockIdentityCard.vue'
import { provideBookDockEditor, useBookDockEditor } from '../../../composables/useBookDockEditor'

const permissions = vi.hoisted(() => ({ manageMetadata: false }))
vi.mock('@/features/auth/composables/usePermissions', () => ({
  usePermissions: () => ({
    hasPermission: () => permissions.manageMetadata,
    hasExplicitPermission: () => permissions.manageMetadata,
    isDemoRestrictedAccount: { value: false },
    isSuperuser: { value: false },
    userPermissions: { value: [] },
  }),
}))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRouter: () => ({ resolve: () => ({ href: '/settings/metadata/genres-and-tags' }) }),
}))
vi.mock('@/lib/api', () => ({
  api: vi.fn<() => Promise<Response>>(() => Promise.resolve(new Response('[]', { status: 200 }))),
}))
vi.mock('../../../composables/useBookDockDetail', async () => {
  const { ref } = await import('vue')
  return {
    useBookDockDetail: () => ({
      saved: ref(false),
      saveError: ref(null),
      setTarget: vi.fn<() => void>(),
      coverUrl: () => '',
      saveMetadata: vi.fn<() => Promise<null>>(() => Promise.resolve(null)),
    }),
  }
})

const FILE = { id: 7, status: 'ready', processing: null, embeddedMetadata: { title: 'Dune' }, selectedMetadata: null } as unknown as BookDockFile

function mountCard() {
  const Host = defineComponent({
    setup() {
      provideBookDockEditor(useBookDockEditor(ref(FILE), () => undefined))
      return () => h(BookDockIdentityCard, { libraryId: null })
    },
  })
  return mount(Host, { global: { plugins: [i18n] } })
}

describe('BookDockIdentityCard genre and tag shortcuts', () => {
  it('links people who can edit the genre and tag lists to them in a new tab', () => {
    expect(mountCard().find('[data-testid="book-dock-manage-genres-tags"]').exists()).toBe(false)

    permissions.manageMetadata = true
    try {
      const link = mountCard().get('[data-testid="book-dock-manage-genres-tags"]')
      expect(link.attributes('href')).toBe('/settings/metadata/genres-and-tags')
      expect(link.attributes('target')).toBe('_blank')
    } finally {
      permissions.manageMetadata = false
    }
  })
})

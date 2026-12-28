import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useThemeStore } from '@/stores/theme'
import AppearancePreferenceStorage from '../AppearancePreferenceStorage.vue'

const apiMock = vi.hoisted(() => vi.fn<(path: string, init?: RequestInit) => Promise<{ ok: boolean; json: () => Promise<unknown> }>>())
const user = ref({ id: 1, settings: { syncThemePreferences: false } })

vi.mock('@/lib/api', () => ({ api: apiMock, getAccessToken: () => 'token' }))
vi.mock('vue-sonner', () => ({ toast: { error: vi.fn<() => void>(), success: vi.fn<() => void>() } }))
vi.mock('vue-i18n', async (importOriginal) => ({ ...(await importOriginal<object>()), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/features/auth/composables/useAuth', () => ({
  useAuth: () => ({ user, updateUser: vi.fn<() => void>(), setUser: vi.fn<() => void>(), fetchMe: vi.fn<() => void>() }),
}))
vi.mock('@/features/auth/composables/usePermissions', () => ({ usePermissions: () => ({ isDemoRestrictedAccount: ref(false) }) }))

describe('AppearancePreferenceStorage', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
    apiMock.mockReset()
    apiMock.mockResolvedValue({ ok: true, json: async () => ({ settings: null }) })
  })

  it('sends the whole look, fonts included, when account sync starts with nothing saved', async () => {
    const store = useThemeStore()
    store.setHeadingFont('interface')
    store.setInterfaceFont('quicksand')

    const wrapper = mount(AppearancePreferenceStorage)
    await wrapper.findAll('.cursor-pointer')[1]!.trigger('click')
    await flushPromises()

    const seed = apiMock.mock.calls.find(([path, init]) => path.endsWith('/user-preferences/theme') && init?.method === 'PUT')
    expect(JSON.parse(String(seed?.[1]?.body)).settings).toMatchObject({ headingFont: 'interface', interfaceFont: 'quicksand' })
  })
})

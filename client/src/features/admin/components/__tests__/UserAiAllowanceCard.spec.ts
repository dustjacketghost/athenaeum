import { mount } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { Permission, type UserAiAllowance } from '@bookorbit/types'

import UserAiAllowanceCard from '../UserAiAllowanceCard.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

const allowance = ref<UserAiAllowance | null>(null)

vi.mock('../../composables/useUserAiAllowance', () => ({
  useUserAiAllowance: () => ({
    allowance,
    draft: ref(''),
    loading: ref(false),
    saving: ref(false),
    loadFailed: ref(false),
    saveFailed: ref(false),
    invalid: computed(() => false),
    dirty: computed(() => false),
    save: vi.fn<() => Promise<void>>(),
  }),
}))

const WARNING = 'adminFeature.userForm.aiAllowance.zeroLimitWarning'

function state(monthlyLimit: number | null): UserAiAllowance {
  return { month: '2026-12', monthlyLimit, spentMicros: 0, exempt: false, usedUp: false }
}

function mountCard(selected: string[], isSuperuserTarget = false) {
  return mount(UserAiAllowanceCard, { props: { userId: 7, isSuperuserTarget, selected: new Set(selected) } })
}

describe('UserAiAllowanceCard', () => {
  it('warns when an AI feature is switched on and the limit is still $0', () => {
    allowance.value = state(0)
    expect(mountCard([Permission.ReadingHelpAccess]).text()).toContain(WARNING)
  })

  it('does not call a $0 limit used up', () => {
    allowance.value = { ...state(0), usedUp: true }
    expect(mountCard([Permission.ReadingHelpAccess]).text()).not.toContain('adminFeature.userForm.aiAllowance.usedUp')
    allowance.value = { ...state(2), usedUp: true }
    expect(mountCard([Permission.ReadingHelpAccess]).text()).toContain('adminFeature.userForm.aiAllowance.usedUp')
  })

  it('stays quiet once a limit is set', () => {
    allowance.value = state(2)
    expect(mountCard([Permission.ReadingHelpAccess]).text()).not.toContain(WARNING)
  })

  it('stays quiet when no AI feature is switched on', () => {
    allowance.value = state(0)
    expect(mountCard([Permission.LibraryDownload]).text()).not.toContain(WARNING)
  })

  it('stays quiet for a superuser, who is never limited', () => {
    allowance.value = state(null)
    expect(mountCard([Permission.SceneSkipAccess], true).text()).not.toContain(WARNING)
  })

  it('stays quiet until the limit has loaded', () => {
    allowance.value = null
    expect(mountCard([Permission.SceneSkipAccess]).text()).not.toContain(WARNING)
  })
})

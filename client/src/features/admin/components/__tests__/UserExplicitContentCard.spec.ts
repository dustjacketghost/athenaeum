import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { Permission } from '@bookorbit/types'

import UserExplicitContentCard from '../UserExplicitContentCard.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

function mountCard(mayToggle?: (permissionName: string, turningOn: boolean) => boolean) {
  return mount(UserExplicitContentCard, {
    props: { selected: new Set([Permission.ExplicitContentBlocked]), isSuperuserTarget: false, mayToggle },
  })
}

describe('UserExplicitContentCard', () => {
  it('disables the box when the viewer may not lift the block', () => {
    const mayToggle = vi.fn<(permissionName: string, turningOn: boolean) => boolean>(() => false)
    const box = mountCard(mayToggle).get('input[type="checkbox"]')

    expect(box.attributes('disabled')).toBeDefined()
    expect(mayToggle).toHaveBeenCalledWith(Permission.ExplicitContentBlocked, false)
  })

  it('leaves the box usable when nothing restricts the viewer', () => {
    expect(mountCard().get('input[type="checkbox"]').attributes('disabled')).toBeUndefined()
  })
})

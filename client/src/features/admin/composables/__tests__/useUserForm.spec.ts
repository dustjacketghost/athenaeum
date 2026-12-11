import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { Permission } from '@bookorbit/types'

import { useUserForm } from '../useUserForm'

const viewer = vi.hoisted(() => ({ isSuperuser: { value: false }, userPermissions: { value: [] as string[] } }))

vi.mock('@/lib/api', () => ({ api: vi.fn<(input: string, init?: RequestInit) => Promise<unknown>>() }))
vi.mock('@/features/auth/composables/usePermissions', () => ({ usePermissions: () => viewer }))

function newAccountForm(startingPermissions: Permission[] = []) {
  return useUserForm(ref(null), ref(undefined), ref(startingPermissions))
}

beforeEach(() => {
  viewer.isSuperuser.value = false
  viewer.userPermissions.value = [Permission.ManageUsers, Permission.LibraryDownload]
})

describe('useUserForm permission granting', () => {
  it('lets someone who is not an administrator tick only permissions they hold', () => {
    const form = newAccountForm()

    form.togglePermission(Permission.ManageLibraries)
    expect(form.selectedPermissionNames.value.has(Permission.ManageLibraries)).toBe(false)

    form.togglePermission(Permission.LibraryDownload)
    expect(form.selectedPermissionNames.value.has(Permission.LibraryDownload)).toBe(true)
    expect(form.grantsOwnPermissionsOnly.value).toBe(true)
  })

  it('drops starting permissions and preset entries the viewer does not hold', () => {
    const form = newAccountForm([Permission.LibraryDownload, Permission.KoboSync])
    expect([...form.selectedPermissionNames.value]).toEqual([Permission.LibraryDownload])

    form.applyPreset('admin')
    expect([...form.selectedPermissionNames.value].sort()).toEqual([Permission.LibraryDownload, Permission.ManageUsers].sort())
  })

  it('lets a restriction be added, but not lifted by someone who is under it', () => {
    viewer.userPermissions.value = [Permission.ManageUsers, Permission.ExplicitContentBlocked]
    const form = newAccountForm()

    form.togglePermission(Permission.ExplicitContentBlocked)
    expect(form.selectedPermissionNames.value.has(Permission.ExplicitContentBlocked)).toBe(true)
    form.togglePermission(Permission.ExplicitContentBlocked)
    expect(form.selectedPermissionNames.value.has(Permission.ExplicitContentBlocked)).toBe(true)
  })

  it('leaves an administrator unrestricted', () => {
    viewer.isSuperuser.value = true
    const form = newAccountForm([Permission.KoboSync])

    form.togglePermission(Permission.ManageLibraries)
    expect(form.selectedPermissionNames.value.has(Permission.ManageLibraries)).toBe(true)
    expect(form.selectedPermissionNames.value.has(Permission.KoboSync)).toBe(true)
    expect(form.grantsOwnPermissionsOnly.value).toBe(false)
  })
})

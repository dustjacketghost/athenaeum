import { Permission, PERMISSION_REQUIRES } from '@bookorbit/types'

export interface PermissionGroup {
  id: string
  use: Permission[]
  manage: Permission[]
}

/**
 * The order the user form renders. Groups that pair a personal capability with its administration
 * come first; everything that only an administrator ever holds collapses into a single group at the
 * end, because splitting it three ways spent three headings on rows that are all the same answer to
 * "should this account run the server".
 */
/** Fork: the features that spend AI money, which the monthly AI limit card warns about. */
export const AI_FEATURE_PERMISSIONS: Permission[] = [
  Permission.LibraryGenerateStoryGuide,
  Permission.ReadingHelpAccess,
  Permission.VisionScanAccess,
  Permission.SceneSkipAccess,
]

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    id: 'libraryBooks',
    use: [
      Permission.LibraryDownload,
      Permission.LibraryUpload,
      Permission.LibraryEditMetadata,
      Permission.LibraryGenerateReadAloud,
      Permission.DiscoverExternal,
    ],
    manage: [Permission.LibraryDeleteBooks, Permission.LibraryMergeBooks],
  },
  {
    // Fork: every feature that spends AI money, together, so each can be switched per person.
    id: 'aiFeatures',
    use: AI_FEATURE_PERMISSIONS,
    manage: [],
  },
  {
    id: 'bookRequests',
    use: [Permission.BookRequestAccess, Permission.BookRequestAutoApprove, Permission.BookRequestSelfFulfill, Permission.NewReleasesAccess],
    manage: [Permission.ManageBookRequests],
  },
  {
    id: 'devicesAccess',
    use: [Permission.KoboSync, Permission.KoreaderSync, Permission.OpdsAccess, Permission.ApiKeys],
    manage: [],
  },
  {
    id: 'readingIntegrations',
    use: [Permission.HardcoverSync, Permission.ReadwiseSync, Permission.StorygraphSync],
    manage: [],
  },
  {
    id: 'bookDock',
    use: [Permission.BookDockAccess],
    manage: [Permission.ManageBookDock],
  },
  {
    id: 'emailNotifications',
    use: [Permission.EmailSend, Permission.NotificationAccess],
    manage: [Permission.ManageEmail],
  },
  {
    id: 'administration',
    use: [],
    manage: [
      Permission.ManageLibraries,
      Permission.ManageMetadataConfig,
      Permission.ManageIcons,
      Permission.ManageUsers,
      Permission.ViewUserActivity,
      Permission.ViewAuditLog,
      Permission.ManageAppSettings,
    ],
  },
]

export const RESTRICTION_PERMISSIONS: Permission[] = [Permission.DemoRestricted]

export function permissionsInGroup(group: PermissionGroup): Permission[] {
  return [...group.use, ...group.manage]
}

/** Every permission the presets and the permission grid deal in, restrictions excluded. */
export function grantingPermissions(): Permission[] {
  return PERMISSION_GROUPS.flatMap(permissionsInGroup)
}

export function isRestrictionPermission(permissionName: string): boolean {
  // Fork: the explicit content switch takes something away too, so presets and counts pass it by.
  return RESTRICTION_PERMISSIONS.includes(permissionName as Permission) || permissionName === Permission.ExplicitContentBlocked
}

/**
 * What an ordinary reader gets. Fork: includes requesting books with auto-approval, sending books
 * by email and notifications, because on this server every reader is trusted to ask for books.
 */
const STANDARD_PRESET: Permission[] = [
  Permission.LibraryDownload,
  Permission.BookRequestAccess,
  Permission.BookRequestAutoApprove,
  Permission.KoboSync,
  Permission.KoreaderSync,
  Permission.HardcoverSync,
  Permission.ReadwiseSync,
  Permission.StorygraphSync,
  Permission.OpdsAccess,
  Permission.EmailSend,
  Permission.NotificationAccess,
]

export type PermissionPreset = 'standard' | 'admin' | 'clear'

/** What the preset control reports: a preset the selection matches, or the absence of one. */
export type PermissionSelection = PermissionPreset | 'custom'

export const PERMISSION_PRESETS: PermissionPreset[] = ['clear', 'standard', 'admin']

export function presetPermissions(preset: PermissionPreset): Permission[] {
  switch (preset) {
    case 'admin':
      return grantingPermissions()
    case 'standard':
      return [...STANDARD_PRESET]
    case 'clear':
      return []
  }
}

/**
 * Restrictions are deliberately ignored: `demo_restricted` is set on the Restrictions section and
 * says nothing about which preset the granting permissions match, so a demo account on the standard
 * set still reads as Standard rather than falling through to Custom.
 */
export function detectPermissionSelection(selected: ReadonlySet<string>): PermissionSelection {
  const granted = new Set([...selected].filter((name) => !isRestrictionPermission(name)))
  for (const preset of PERMISSION_PRESETS) {
    const names = presetPermissions(preset)
    if (names.length === granted.size && names.every((name) => granted.has(name))) return preset
  }
  return 'custom'
}

export function toggledPermissions(selected: ReadonlySet<string>, permissionName: string): Set<string> {
  const next = new Set(selected)
  if (next.has(permissionName)) {
    next.delete(permissionName)
    for (const [dependent, required] of Object.entries(PERMISSION_REQUIRES)) {
      if ((required as readonly string[]).includes(permissionName)) next.delete(dependent)
    }
  } else {
    next.add(permissionName)
    for (const required of PERMISSION_REQUIRES[permissionName as Permission] ?? []) next.add(required)
  }
  return next
}

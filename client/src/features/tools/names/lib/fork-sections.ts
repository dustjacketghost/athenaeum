import type { LocationQuery, RouteLocationRaw } from 'vue-router'
import type { EntityType } from '@bookorbit/types'
import { NAME_KINDS, REMEMBERED_SECTIONS, type NamesSection } from './kinds'

/**
 * Fork: genres and tags are kept on the Genres & Tags page in Settings, blocked genres included, so
 * Name Cleanup does not offer them a second time.
 */
const HIDDEN_SECTIONS: ReadonlySet<NamesSection> = new Set<NamesSection>(['genre', 'tag', 'blocked-genres'])

export const SHOWN_NAME_KINDS: readonly EntityType[] = NAME_KINDS.filter((kind) => !HIDDEN_SECTIONS.has(kind))
export const SHOWN_REMEMBERED_SECTIONS = REMEMBERED_SECTIONS.filter((section) => !HIDDEN_SECTIONS.has(section))

/** Old links and bookmarks to a hidden list open the page that took it over, for those who may see it. */
export function hiddenSectionRedirect(query: LocationQuery, mayManageLists: boolean): RouteLocationRaw | true {
  if (!HIDDEN_SECTIONS.has(query.type as NamesSection)) return true
  return mayManageLists ? { name: 'settings-metadata-genres-and-tags' } : { name: 'tools-name-cleanup' }
}

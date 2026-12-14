import icons from './taxonomy-icons.json'

/**
 * Fork. The drawings age groups and genres can wear, by Iconify id. Copied from the Huge Icons,
 * Solar and IconOven packages, whose licences are in fork-icons/NOTICES.txt.
 */
const TAXONOMY_ICONS: Readonly<Record<string, string>> = icons

export function taxonomyIconBody(id: string | null | undefined): string | null {
  return id ? (TAXONOMY_ICONS[id] ?? null) : null
}

export const TAXONOMY_ICON_IDS: readonly string[] = Object.keys(TAXONOMY_ICONS).sort()

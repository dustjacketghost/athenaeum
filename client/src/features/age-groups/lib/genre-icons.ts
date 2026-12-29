/**
 * Fork. The icon Hads picked for each genre on the Icon picks page ("Genres and age groups" tab).
 * Genres come from providers as free text, so a name is matched whole first and then by the words
 * in it ("Paranormal Romance" wears the moon), and a genre matching nothing gets the shared genre
 * icon from the book page instead.
 */
const GENRE_ICONS: readonly (readonly [keywords: readonly string[], icon: string])[] = [
  [['litrpg', 'gamelit'], 'iconoven:dice-d20'],
  [['self-help', 'self help', 'personal growth', 'self-improvement'], 'hugeicons:sprout'],
  [['non-fiction', 'nonfiction', 'non fiction'], 'reicon:lightbulb'],
  [['memoir', 'biography', 'autobiography'], 'keyline-icons:signature'],
  [['science fiction', 'sci-fi', 'scifi', 'sf'], 'keyline-icons:alien'],
  [['realistic fiction', 'realistic'], 'keyline-icons:buildings'],
  [['literary fiction', 'literary'], 'keyline-icons:feather-2'],
  [['paranormal', 'supernatural'], 'solar:moon-stars-linear'],
  [['fantasy'], 'hugeicons:potion'],
  [['romance', 'romantic'], 'solar:heart-linear'],
  [['mystery', 'mysteries', 'detective', 'crime'], 'keyline-icons:fingerprint-pattern'],
  [['thriller', 'thrillers', 'suspense'], 'iconoven:crosshair'],
  [['horror'], 'iconaut:axe'],
  [['historical', 'history'], 'iconoven:column-greek'],
  [['adventure', 'adventures'], 'keyline-icons:map'],
]

function normalizeGenre(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

function hasWords(text: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(text)
}

/** The Iconify id for a genre's icon, or null when no picked icon fits it. */
export function genreIconFor(name: string): string | null {
  const text = normalizeGenre(name)
  if (!text) return null
  for (const [keywords, icon] of GENRE_ICONS) {
    if (keywords.includes(text)) return icon
  }
  for (const [keywords, icon] of GENRE_ICONS) {
    if (keywords.some((keyword) => hasWords(text, keyword))) return icon
  }
  return null
}

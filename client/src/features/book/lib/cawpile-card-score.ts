import { ref } from 'vue'

/**
 * Whether the signed-in reader rates with CAWPILE, kept in step with their settings by `syncRatingScale`.
 * It lives here, apart from auth, so a book card can read it without pulling in the router.
 */
export const currentCawpileEnabled = ref(false)

/** The CAWPILE score a book shows as its rating, or null when it shows its stars. */
export function shownCawpileScore(score: number | null | undefined): number | null {
  return currentCawpileEnabled.value ? (score ?? null) : null
}

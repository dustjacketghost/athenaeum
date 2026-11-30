/**
 * Fork: typed 10-point ratings. Ratings are stored as stars out of 5, so 8.5 out of 10 is 4.25 stars.
 */

/** A typed 10-point rating as stored stars, or null when it is not 1 to 10 in steps of 0.5. */
export function parseTenPointRating(text: string): number | null {
  const normalized = text.trim().replace(',', '.')
  if (!/^\d{1,2}(\.\d+)?$/.test(normalized)) return null
  const value = Number(normalized)
  if (!Number.isFinite(value) || value < 1 || value > 10) return null
  if (Math.round(value * 2) !== value * 2) return null
  return value / 2
}

export function starsToTenPoints(stars: number): number {
  return Math.round(stars * 2 * 100) / 100
}

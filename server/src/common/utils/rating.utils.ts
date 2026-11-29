/**
 * `rating` keeps the nearest whole star (half stars round up, never below 1) for features and clients
 * that only understand whole stars; `ratingExact` holds the precise value when it is not whole.
 */
export function ratingColumns(value: number | null): { rating: number | null; ratingExact: number | null } {
  return {
    rating: value === null ? null : Math.max(1, Math.floor(value + 0.5)),
    ratingExact: value === null || Number.isInteger(value) ? null : value,
  };
}

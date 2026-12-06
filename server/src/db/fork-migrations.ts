/**
 * Fork only. These migrations were written in this fork before some of upstream's reached it, and
 * were renumbered after upstream's when the two were merged. Their SQL and journal `when` stay as
 * first deployed, because databases record them by both, so their times fall between upstream's
 * instead of after them. The journal tests check their order among themselves rather than against
 * upstream's entries. Databases that ran them before upstream's catch up through
 * applySkippedMigrations in server/src/scripts/skipped-migration-compatibility.ts. The list is
 * rewritten by src/scripts/renumber-fork-migrations.ts at each upstream merge.
 */
export const FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES: ReadonlySet<string> = new Set([
  '0180_request_tracking_and_not_interested',
  '0181_folder_covers_and_metadata_json',
  '0182_chapters_write_on_save',
  '0183_age_ratings_and_sort_keys',
  '0184_new_releases',
  '0185_rename_on_add_file',
  '0186_remove_age_ratings',
  '0187_author_links',
  '0188_author_aliases',
  '0189_request_tracking_source',
  '0190_author_pen_names',
  '0191_book_dock_merged_into',
  '0192_book_request_tracking_grabbed',
  '0193_person_name_key_indexes',
  '0194_book_request_saved_views',
  '0195_book_pinned_primary_file',
  '0196_scan_job_changes',
  '0197_series_shared_names',
  '0198_series_review_dismissals',
  '0199_release_unfollows',
  '0200_release_delivery_series',
  '0201_series_pending_units',
  '0202_rating_eighth_steps',
]);

/** The entry each journal entry's `when` must be later than, or undefined for the first of its kind. */
export function previousComparableEntry<T extends { tag: string }>(entries: readonly T[], index: number): T | undefined {
  const forkOnly = FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[index]!.tag);
  for (let i = index - 1; i >= 0; i -= 1) {
    if (FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[i]!.tag) === forkOnly) return entries[i];
  }
  return undefined;
}

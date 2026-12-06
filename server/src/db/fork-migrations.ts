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
  '0181_request_tracking_and_not_interested',
  '0182_folder_covers_and_metadata_json',
  '0183_chapters_write_on_save',
  '0184_age_ratings_and_sort_keys',
  '0185_new_releases',
  '0186_rename_on_add_file',
  '0187_remove_age_ratings',
  '0188_author_links',
  '0189_author_aliases',
  '0190_request_tracking_source',
  '0191_author_pen_names',
  '0192_book_dock_merged_into',
  '0193_book_request_tracking_grabbed',
  '0194_person_name_key_indexes',
  '0195_book_request_saved_views',
  '0196_book_pinned_primary_file',
  '0197_scan_job_changes',
  '0198_series_shared_names',
  '0199_series_review_dismissals',
  '0200_release_unfollows',
  '0201_release_delivery_series',
  '0202_series_pending_units',
  '0203_rating_eighth_steps',
]);

/** The entry each journal entry's `when` must be later than, or undefined for the first of its kind. */
export function previousComparableEntry<T extends { tag: string }>(entries: readonly T[], index: number): T | undefined {
  const forkOnly = FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[index]!.tag);
  for (let i = index - 1; i >= 0; i -= 1) {
    if (FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[i]!.tag) === forkOnly) return entries[i];
  }
  return undefined;
}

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
  '0173_request_tracking_and_not_interested',
  '0174_folder_covers_and_metadata_json',
  '0175_chapters_write_on_save',
  '0176_age_ratings_and_sort_keys',
  '0177_new_releases',
  '0178_rename_on_add_file',
  '0179_remove_age_ratings',
  '0180_author_links',
  '0181_author_aliases',
  '0182_request_tracking_source',
  '0183_author_pen_names',
  '0184_book_dock_merged_into',
  '0185_book_request_tracking_grabbed',
  '0186_person_name_key_indexes',
  '0187_book_request_saved_views',
  '0188_book_pinned_primary_file',
  '0189_scan_job_changes',
  '0190_series_shared_names',
  '0191_series_review_dismissals',
  '0192_release_unfollows',
  '0193_release_delivery_series',
  '0194_series_pending_units',
  '0195_rating_eighth_steps',
]);

/** The entry each journal entry's `when` must be later than, or undefined for the first of its kind. */
export function previousComparableEntry<T extends { tag: string }>(entries: readonly T[], index: number): T | undefined {
  const forkOnly = FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[index]!.tag);
  for (let i = index - 1; i >= 0; i -= 1) {
    if (FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[i]!.tag) === forkOnly) return entries[i];
  }
  return undefined;
}

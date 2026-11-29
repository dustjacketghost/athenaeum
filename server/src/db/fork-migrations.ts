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
  '0171_request_tracking_and_not_interested',
  '0172_folder_covers_and_metadata_json',
  '0173_chapters_write_on_save',
  '0174_age_ratings_and_sort_keys',
  '0175_new_releases',
  '0176_rename_on_add_file',
  '0177_remove_age_ratings',
  '0178_author_links',
  '0179_author_aliases',
  '0180_request_tracking_source',
  '0181_author_pen_names',
  '0182_book_dock_merged_into',
  '0183_book_request_tracking_grabbed',
  '0184_person_name_key_indexes',
  '0185_book_request_saved_views',
  '0186_book_pinned_primary_file',
  '0187_scan_job_changes',
  '0188_series_shared_names',
  '0189_series_review_dismissals',
  '0190_release_unfollows',
  '0191_release_delivery_series',
]);

/** The entry each journal entry's `when` must be later than, or undefined for the first of its kind. */
export function previousComparableEntry<T extends { tag: string }>(entries: readonly T[], index: number): T | undefined {
  const forkOnly = FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[index]!.tag);
  for (let i = index - 1; i >= 0; i -= 1) {
    if (FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[i]!.tag) === forkOnly) return entries[i];
  }
  return undefined;
}

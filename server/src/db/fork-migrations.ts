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
  '0184_request_tracking_and_not_interested',
  '0185_folder_covers_and_metadata_json',
  '0186_chapters_write_on_save',
  '0187_age_ratings_and_sort_keys',
  '0188_new_releases',
  '0189_rename_on_add_file',
  '0190_remove_age_ratings',
  '0191_author_links',
  '0192_author_aliases',
  '0193_request_tracking_source',
  '0194_author_pen_names',
  '0195_book_dock_merged_into',
  '0196_book_request_tracking_grabbed',
  '0197_person_name_key_indexes',
  '0198_book_request_saved_views',
  '0199_book_pinned_primary_file',
  '0200_scan_job_changes',
  '0201_series_shared_names',
  '0202_series_review_dismissals',
  '0203_release_unfollows',
  '0204_release_delivery_series',
  '0205_series_pending_units',
  '0206_rating_eighth_steps',
  '0207_story_recaps',
  '0208_story_so_far',
  '0209_user_ai_allowances',
  '0210_scene_skip_scans',
  '0211_explicit_flags',
  '0212_author_pen_name_suggestions',
]);

/** The entry each journal entry's `when` must be later than, or undefined for the first of its kind. */
export function previousComparableEntry<T extends { tag: string }>(entries: readonly T[], index: number): T | undefined {
  const forkOnly = FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[index]!.tag);
  for (let i = index - 1; i >= 0; i -= 1) {
    if (FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[i]!.tag) === forkOnly) return entries[i];
  }
  return undefined;
}

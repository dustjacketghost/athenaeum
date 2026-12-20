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
  '0190_request_tracking_and_not_interested',
  '0191_folder_covers_and_metadata_json',
  '0192_chapters_write_on_save',
  '0193_age_ratings_and_sort_keys',
  '0194_new_releases',
  '0195_rename_on_add_file',
  '0196_remove_age_ratings',
  '0197_author_links',
  '0198_author_aliases',
  '0199_request_tracking_source',
  '0200_author_pen_names',
  '0201_book_dock_merged_into',
  '0202_book_request_tracking_grabbed',
  '0203_person_name_key_indexes',
  '0204_book_request_saved_views',
  '0205_book_pinned_primary_file',
  '0206_scan_job_changes',
  '0207_series_shared_names',
  '0208_series_review_dismissals',
  '0209_release_unfollows',
  '0210_release_delivery_series',
  '0211_series_pending_units',
  '0212_rating_eighth_steps',
  '0213_story_recaps',
  '0214_story_so_far',
  '0215_user_ai_allowances',
  '0216_scene_skip_scans',
  '0217_explicit_flags',
  '0218_author_pen_name_suggestions',
  '0219_recap_voice_preferences',
  '0220_age_groups',
  '0221_taxonomy_lists',
  '0222_taxonomy_tag_groups',
  '0223_series_names_by_kind',
]);

/** The entry each journal entry's `when` must be later than, or undefined for the first of its kind. */
export function previousComparableEntry<T extends { tag: string }>(entries: readonly T[], index: number): T | undefined {
  const forkOnly = FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[index]!.tag);
  for (let i = index - 1; i >= 0; i -= 1) {
    if (FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[i]!.tag) === forkOnly) return entries[i];
  }
  return undefined;
}

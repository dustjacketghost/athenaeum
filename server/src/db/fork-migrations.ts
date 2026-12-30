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
  '0198_request_tracking_and_not_interested',
  '0199_folder_covers_and_metadata_json',
  '0200_chapters_write_on_save',
  '0201_age_ratings_and_sort_keys',
  '0202_new_releases',
  '0203_rename_on_add_file',
  '0204_remove_age_ratings',
  '0205_author_links',
  '0206_author_aliases',
  '0207_request_tracking_source',
  '0208_author_pen_names',
  '0209_book_dock_merged_into',
  '0210_book_request_tracking_grabbed',
  '0211_person_name_key_indexes',
  '0212_book_request_saved_views',
  '0213_book_pinned_primary_file',
  '0214_scan_job_changes',
  '0215_series_shared_names',
  '0216_series_review_dismissals',
  '0217_release_unfollows',
  '0218_release_delivery_series',
  '0219_series_pending_units',
  '0220_rating_eighth_steps',
  '0221_story_recaps',
  '0222_story_so_far',
  '0223_user_ai_allowances',
  '0224_scene_skip_scans',
  '0225_explicit_flags',
  '0226_author_pen_name_suggestions',
  '0227_recap_voice_preferences',
  '0228_age_groups',
  '0229_taxonomy_lists',
  '0230_taxonomy_tag_groups',
  '0231_series_names_by_kind',
  '0232_scene_skip_queue',
  '0233_scene_skip_missed',
  '0234_storygraph_ratings',
  '0235_book_endings',
  '0236_book_file_originals',
  '0237_series_auto_request',
]);

/** The entry each journal entry's `when` must be later than, or undefined for the first of its kind. */
export function previousComparableEntry<T extends { tag: string }>(entries: readonly T[], index: number): T | undefined {
  const forkOnly = FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[index]!.tag);
  for (let i = index - 1; i >= 0; i -= 1) {
    if (FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[i]!.tag) === forkOnly) return entries[i];
  }
  return undefined;
}

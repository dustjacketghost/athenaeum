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
  '0194_request_tracking_and_not_interested',
  '0195_folder_covers_and_metadata_json',
  '0196_chapters_write_on_save',
  '0197_age_ratings_and_sort_keys',
  '0198_new_releases',
  '0199_rename_on_add_file',
  '0200_remove_age_ratings',
  '0201_author_links',
  '0202_author_aliases',
  '0203_request_tracking_source',
  '0204_author_pen_names',
  '0205_book_dock_merged_into',
  '0206_book_request_tracking_grabbed',
  '0207_person_name_key_indexes',
  '0208_book_request_saved_views',
  '0209_book_pinned_primary_file',
  '0210_scan_job_changes',
  '0211_series_shared_names',
  '0212_series_review_dismissals',
  '0213_release_unfollows',
  '0214_release_delivery_series',
  '0215_series_pending_units',
  '0216_rating_eighth_steps',
  '0217_story_recaps',
  '0218_story_so_far',
  '0219_user_ai_allowances',
  '0220_scene_skip_scans',
  '0221_explicit_flags',
  '0222_author_pen_name_suggestions',
  '0223_recap_voice_preferences',
  '0224_age_groups',
  '0225_taxonomy_lists',
  '0226_taxonomy_tag_groups',
  '0227_series_names_by_kind',
  '0228_scene_skip_queue',
  '0229_scene_skip_missed',
  '0230_storygraph_ratings',
  '0231_book_endings',
  '0232_book_file_originals',
]);

/** The entry each journal entry's `when` must be later than, or undefined for the first of its kind. */
export function previousComparableEntry<T extends { tag: string }>(entries: readonly T[], index: number): T | undefined {
  const forkOnly = FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[index]!.tag);
  for (let i = index - 1; i >= 0; i -= 1) {
    if (FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[i]!.tag) === forkOnly) return entries[i];
  }
  return undefined;
}

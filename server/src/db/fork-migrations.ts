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
  '0193_request_tracking_and_not_interested',
  '0194_folder_covers_and_metadata_json',
  '0195_chapters_write_on_save',
  '0196_age_ratings_and_sort_keys',
  '0197_new_releases',
  '0198_rename_on_add_file',
  '0199_remove_age_ratings',
  '0200_author_links',
  '0201_author_aliases',
  '0202_request_tracking_source',
  '0203_author_pen_names',
  '0204_book_dock_merged_into',
  '0205_book_request_tracking_grabbed',
  '0206_person_name_key_indexes',
  '0207_book_request_saved_views',
  '0208_book_pinned_primary_file',
  '0209_scan_job_changes',
  '0210_series_shared_names',
  '0211_series_review_dismissals',
  '0212_release_unfollows',
  '0213_release_delivery_series',
  '0214_series_pending_units',
  '0215_rating_eighth_steps',
  '0216_story_recaps',
  '0217_story_so_far',
  '0218_user_ai_allowances',
  '0219_scene_skip_scans',
  '0220_explicit_flags',
  '0221_author_pen_name_suggestions',
  '0222_recap_voice_preferences',
  '0223_age_groups',
  '0224_taxonomy_lists',
  '0225_taxonomy_tag_groups',
  '0226_series_names_by_kind',
  '0227_scene_skip_queue',
  '0228_scene_skip_missed',
  '0229_storygraph_ratings',
  '0230_book_endings',
]);

/** The entry each journal entry's `when` must be later than, or undefined for the first of its kind. */
export function previousComparableEntry<T extends { tag: string }>(entries: readonly T[], index: number): T | undefined {
  const forkOnly = FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[index]!.tag);
  for (let i = index - 1; i >= 0; i -= 1) {
    if (FORK_MIGRATIONS_BEFORE_UPSTREAM_TIMES.has(entries[i]!.tag) === forkOnly) return entries[i];
  }
  return undefined;
}

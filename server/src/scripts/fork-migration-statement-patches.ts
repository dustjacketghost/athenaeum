import type { MigrationMeta } from 'drizzle-orm/migrator';

/**
 * Fork only. Upstream's 0184_add_magazines and the fork's series_shared_names each replace the old
 * one-series-per-name index (book_series_normalized_name_uidx): upstream with one series per name and
 * kind, the fork with one per name and variant. Neither file may change, because the database tracks
 * migrations by their content, so the statements that would collide are adjusted here as they run,
 * and the fork's 0231_series_names_by_kind then settles on one series per name, kind and variant.
 *
 * - Whichever of the two runs second finds the old index gone, so its drop must tolerate that.
 * - A database that already has the fork's same-name series gets upstream's migration through
 *   applySkippedMigrations. There, upstream's one-series-per-name-and-kind index would refuse two
 *   series of one name, so it is built with the variant as well (series_names_by_kind replaces it either way).
 *
 * Each patch names the migration by its journal `when` and the statement by its exact text, so a
 * statement that is not there exactly as written is left alone.
 */
export type MigrationRunPath = 'drizzle' | 'skipped';

type StatementPatch = {
  folderMillis: number;
  from: string;
  to: string;
  paths: readonly MigrationRunPath[];
};

const ADD_MAGAZINES_MILLIS = 1797133593096;
const SERIES_SHARED_NAMES_MILLIS = 1795722987166;

const DROP_OLD_NAME_INDEX = 'DROP INDEX "book_series_normalized_name_uidx";';
const DROP_OLD_NAME_INDEX_IF_PRESENT = 'DROP INDEX IF EXISTS "book_series_normalized_name_uidx";';

export const FORK_STATEMENT_PATCHES: readonly StatementPatch[] = [
  { folderMillis: SERIES_SHARED_NAMES_MILLIS, from: DROP_OLD_NAME_INDEX, to: DROP_OLD_NAME_INDEX_IF_PRESENT, paths: ['drizzle', 'skipped'] },
  { folderMillis: ADD_MAGAZINES_MILLIS, from: DROP_OLD_NAME_INDEX, to: DROP_OLD_NAME_INDEX_IF_PRESENT, paths: ['drizzle', 'skipped'] },
  {
    folderMillis: ADD_MAGAZINES_MILLIS,
    from: 'CREATE UNIQUE INDEX "book_series_normalized_name_kind_uidx" ON "book_series" USING btree ("normalized_name","kind");',
    to: 'CREATE UNIQUE INDEX "book_series_normalized_name_kind_uidx" ON "book_series" USING btree ("normalized_name","kind","name_variant");',
    paths: ['skipped'],
  },
];

/** The migrations with the patches for `path` applied to their statements. Hashes stay as read, so the ledger still matches the files. */
export function withForkStatementPatches<T extends Pick<MigrationMeta, 'folderMillis' | 'sql'>>(
  migrations: readonly T[],
  path: MigrationRunPath,
  patches: readonly StatementPatch[] = FORK_STATEMENT_PATCHES,
): T[] {
  return migrations.map((migration) => {
    const relevant = patches.filter((patch) => patch.folderMillis === migration.folderMillis && patch.paths.includes(path));
    if (relevant.length === 0) return migration;
    const sql = migration.sql.map((statement) => {
      const patch = relevant.find((candidate) => candidate.from === statement.trim());
      return patch ? statement.replace(patch.from, patch.to) : statement;
    });
    return { ...migration, sql };
  });
}

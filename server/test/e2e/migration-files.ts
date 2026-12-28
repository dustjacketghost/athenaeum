import { readFile } from 'fs/promises';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import type { Client } from 'pg';

import { withForkStatementPatches } from '../../src/scripts/fork-migration-statement-patches';

export const MIGRATIONS_DIRECTORY = join(dirname(fileURLToPath(import.meta.url)), '../../src/db/migrations');

const STATEMENT_BREAKPOINT = '--> statement-breakpoint';

/** Applies migration files by name, with the statement patches the real runner applies to a new database. */
export async function applyMigrations(client: Client, filenames: string[]): Promise<void> {
  const journal = JSON.parse(await readFile(join(MIGRATIONS_DIRECTORY, 'meta/_journal.json'), 'utf8')) as {
    entries: { tag: string; when: number }[];
  };
  const whenByFilename = new Map(journal.entries.map((entry) => [`${entry.tag}.sql`, entry.when]));

  for (const filename of filenames) {
    const folderMillis = whenByFilename.get(filename);
    if (folderMillis === undefined) throw new Error(`${filename} is not in the migration journal`);
    const sql = (await readFile(join(MIGRATIONS_DIRECTORY, filename), 'utf8')).split(STATEMENT_BREAKPOINT);
    const [migration] = withForkStatementPatches([{ folderMillis, sql }], 'drizzle');
    await client.query(migration.sql.join(STATEMENT_BREAKPOINT));
  }
}

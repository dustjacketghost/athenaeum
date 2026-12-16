import { join } from 'path';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { describe, expect, it } from 'vitest';

import { FORK_STATEMENT_PATCHES, withForkStatementPatches } from './fork-migration-statement-patches';

const migrations = readMigrationFiles({ migrationsFolder: join(__dirname, '..', 'db', 'migrations') });

describe('withForkStatementPatches', () => {
  it('finds every statement it patches, exactly as written, in the migration it names', () => {
    for (const patch of FORK_STATEMENT_PATCHES) {
      const migration = migrations.find((candidate) => candidate.folderMillis === patch.folderMillis);
      expect(migration, `migration ${patch.folderMillis}`).toBeDefined();
      expect(migration!.sql.map((statement) => statement.trim())).toContain(patch.from);
    }
  });

  it('lets either migration drop the old name index after the other one did', () => {
    const patched = withForkStatementPatches(migrations, 'drizzle');
    const drops = patched
      .flatMap((migration) => migration.sql)
      .filter((statement) => statement.includes('DROP INDEX') && statement.includes('"book_series_normalized_name_uidx"'));
    expect(drops.length).toBeGreaterThan(0);
    expect(drops.every((statement) => statement.includes('DROP INDEX IF EXISTS'))).toBe(true);
  });

  it('builds the per-kind name index with the variant only where the fork migrations ran first', () => {
    const kindIndex = (path: 'drizzle' | 'skipped') =>
      withForkStatementPatches(migrations, path)
        .flatMap((migration) => migration.sql)
        .find((statement) => statement.includes('CREATE UNIQUE INDEX "book_series_normalized_name_kind_uidx"'));
    expect(kindIndex('drizzle')).toContain('("normalized_name","kind");');
    expect(kindIndex('skipped')).toContain('("normalized_name","kind","name_variant");');
  });

  it('keeps hashes and every other statement as read', () => {
    const patched = withForkStatementPatches(migrations, 'skipped');
    expect(patched.map((migration) => migration.hash)).toEqual(migrations.map((migration) => migration.hash));
    const untouched = patched.filter((migration) => !FORK_STATEMENT_PATCHES.some((patch) => patch.folderMillis === migration.folderMillis));
    expect(untouched.every((migration) => migrations.includes(migration))).toBe(true);
  });
});

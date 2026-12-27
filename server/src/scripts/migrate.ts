import { existsSync } from 'fs';
import { join } from 'path';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { PgDialect, PgSession } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';

import { createPostgresClientConfig } from '../db/postgres-connection-config';
import { runBackupStartup } from '../modules/backup/lib/backup-startup';
import { withForkStatementPatches } from './fork-migration-statement-patches';
import { waitForMigrationDatabase } from './migration-connection';
import { dropUnreleasedMigrationRows, reconcileMigrationLedgerTimestamps } from './migration-ledger-compatibility';
import { installPostgresExtensions } from './postgres-extensions';
import { prepareLegacySeriesIndexColumns } from './series-index-migration-compatibility';
import { applySkippedMigrations } from './skipped-migration-compatibility';

function resolveMigrationsFolder(): string {
  const candidates = [
    join(__dirname, '..', '..', 'migrations'),
    join(__dirname, '..', 'db', 'migrations'),
    join(process.cwd(), 'migrations'),
    join(process.cwd(), 'src', 'db', 'migrations'),
  ];

  const match = candidates.find((path) => existsSync(path));
  if (!match) {
    throw new Error(`Unable to locate migrations folder. Checked: ${candidates.join(', ')}`);
  }
  return match;
}

async function runMigrations() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required');
  }

  const pool = new Pool(
    createPostgresClientConfig(connectionString, {
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
    }),
  );

  try {
    await waitForMigrationDatabase(pool);
    await installPostgresExtensions(pool);
    const migrationsFolder = resolveMigrationsFolder();
    const migrationFiles = readMigrationFiles({ migrationsFolder });
    await runBackupStartup(pool, migrationFiles);
    await dropUnreleasedMigrationRows(pool, migrationFiles);
    await reconcileMigrationLedgerTimestamps(pool, migrationFiles);
    await applySkippedMigrations(pool, withForkStatementPatches(migrationFiles, 'skipped'));
    await prepareLegacySeriesIndexColumns(pool);

    // Fork: the call Drizzle's own migrate() makes, but over the statements as patched (see
    // fork-migration-statement-patches). Its database object keeps the dialect and session off its type.
    const db = drizzle(pool) as unknown as { dialect: PgDialect; session: PgSession };
    await db.dialect.migrate(withForkStatementPatches(migrationFiles, 'drizzle'), db.session, { migrationsFolder });

    console.log(`Migrations applied successfully from ${migrationsFolder}`);
  } finally {
    await pool.end();
  }
}

void runMigrations();

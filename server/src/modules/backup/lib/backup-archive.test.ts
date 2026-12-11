import { createWriteStream } from 'fs';
import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { pipeline } from 'stream/promises';
import { ZipArchive } from 'archiver';

import { BACKUP_FORMAT, BACKUP_FORMAT_VERSION, DATABASE_ENTRY, MANIFEST_ENTRY, readManifest } from './backup-archive';

async function writeBackup(path: string, manifest: Record<string, unknown>): Promise<void> {
  const archive = new ZipArchive();
  const done = pipeline(archive, createWriteStream(path));
  archive.append(JSON.stringify(manifest), { name: MANIFEST_ENTRY });
  archive.append('dump', { name: DATABASE_ENTRY });
  await archive.finalize();
  await done;
}

describe('readManifest', () => {
  let dir: string;
  const manifest = { format: BACKUP_FORMAT, formatVersion: BACKUP_FORMAT_VERSION, createdAt: '2026-12-01T00:00:00.000Z', kind: 'manual' };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'backup-archive-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('keeps the folders a backup can hold', async () => {
    const path = join(dir, 'backup.zip');
    await writeBackup(path, { ...manifest, dataDirs: ['covers', 'fonts'] });

    expect((await readManifest(path)).dataDirs).toEqual(['covers', 'fonts']);
  });

  it('drops every other folder a crafted manifest lists, so a restore can never swap it', async () => {
    const path = join(dir, 'backup.zip');
    await writeBackup(path, { ...manifest, dataDirs: ['covers', 'book-dock', '../books', '..', '/etc', 7, null] });

    expect((await readManifest(path)).dataDirs).toEqual(['covers']);
  });

  it('reads a manifest without a folder list as a database-only backup', async () => {
    const path = join(dir, 'backup.zip');
    await writeBackup(path, { ...manifest, dataDirs: 'covers' });

    expect((await readManifest(path)).dataDirs).toEqual([]);
  });
});

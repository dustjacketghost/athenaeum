import { execFileSync } from 'child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { readIdentityFallback } from './identity-fallback';

describe('readIdentityFallback (fork)', () => {
  let root: string;
  let folder: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'identity-fallback-'));
    folder = join(root, 'Marieke Nijkamp', '1.5 - After We Burned');
    await mkdir(folder, { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const blankJson = JSON.stringify({ title: null, subtitle: null, authors: [], description: null });

  it('takes the kept original over the blank metadata.json written after it', async () => {
    await writeFile(join(folder, 'metadata.json'), blankJson);
    await writeFile(
      join(folder, 'metadata.json.bak'),
      JSON.stringify({ title: 'After We Burned', subtitle: ' A Novel ', authors: ['Marieke Nijkamp', '', 3], description: 'Blurb' }),
    );

    await expect(readIdentityFallback(folder)).resolves.toEqual({
      source: 'folder_metadata',
      title: 'After We Burned',
      subtitle: 'A Novel',
      description: 'Blurb',
      authors: ['Marieke Nijkamp'],
    });
  });

  it('does not follow a linked metadata file out of the folder', async () => {
    const elsewhere = join(root, 'elsewhere.json');
    await writeFile(elsewhere, JSON.stringify({ title: 'Another Book', authors: ['Someone Else'] }));
    await symlink(elsewhere, join(folder, 'metadata.json.bak'));

    await expect(readIdentityFallback(folder)).resolves.toMatchObject({ source: 'folder_name', title: 'After We Burned' });
  });

  it.skipIf(process.platform === 'win32')('skips a pipe instead of waiting on it', async () => {
    execFileSync('mkfifo', [join(folder, 'metadata.json.bak')]);

    await expect(readIdentityFallback(folder)).resolves.toMatchObject({ source: 'folder_name' });
  });

  it('skips a kept title PostgreSQL cannot store and drops such an author', async () => {
    await writeFile(join(folder, 'metadata.json.bak'), JSON.stringify({ title: 'Bad\u0000Title' }));
    await writeFile(join(folder, 'metadata.json'), JSON.stringify({ title: 'After We Burned', authors: ['Marieke\u0000', 'Marieke Nijkamp'] }));

    await expect(readIdentityFallback(folder)).resolves.toMatchObject({ title: 'After We Burned', authors: ['Marieke Nijkamp'] });
  });

  it('skips a metadata file over the size limit', async () => {
    await writeFile(join(folder, 'metadata.json.bak'), JSON.stringify({ title: 'After We Burned', description: 'x'.repeat(2 * 1024 * 1024) }));

    await expect(readIdentityFallback(folder)).resolves.toMatchObject({ source: 'folder_name' });
  });

  it('reads metadata.json when there is no kept original', async () => {
    await writeFile(join(folder, 'metadata.json'), JSON.stringify({ title: 'After We Burned', authors: ['Marieke Nijkamp'] }));

    await expect(readIdentityFallback(folder)).resolves.toMatchObject({ source: 'folder_metadata', title: 'After We Burned' });
  });

  it('falls back to the folder name, without its series position, when no saved metadata has a title', async () => {
    await writeFile(join(folder, 'metadata.json'), blankJson);
    await writeFile(join(folder, 'metadata.json.bak'), '{ not json');

    await expect(readIdentityFallback(folder)).resolves.toEqual({
      source: 'folder_name',
      title: 'After We Burned',
      subtitle: null,
      description: null,
      authors: [],
    });
  });

  it('skips saved metadata whose title the database cannot hold, and drops overlong subtitles and authors', async () => {
    await writeFile(join(folder, 'metadata.json.bak'), JSON.stringify({ title: 'x'.repeat(1001), authors: ['Marieke Nijkamp'] }));
    await writeFile(
      join(folder, 'metadata.json'),
      JSON.stringify({ title: 'After We Burned', subtitle: 's'.repeat(1001), authors: ['a'.repeat(501), 'Marieke Nijkamp'] }),
    );

    await expect(readIdentityFallback(folder)).resolves.toMatchObject({
      source: 'folder_metadata',
      title: 'After We Burned',
      subtitle: null,
      authors: ['Marieke Nijkamp'],
    });
  });

  it('keeps a title that only starts with a number', async () => {
    for (const name of ['1984', '1984 Revisited']) {
      const numbered = join(root, name);
      await mkdir(numbered);
      await expect(readIdentityFallback(numbered)).resolves.toMatchObject({ source: 'folder_name', title: name });
    }
  });
});

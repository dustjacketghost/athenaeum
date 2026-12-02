import { mkdir, mkdtemp, readdir, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

import { BookDockPathsService, removeLeftoverFolders } from './book-dock-paths.service';

describe('BookDockPathsService', () => {
  let workDir: string;
  let dock: string;

  beforeEach(async () => {
    workDir = await mkdtemp(join(tmpdir(), 'dock-paths-'));
    dock = join(workDir, 'book-dock');
    await mkdir(dock, { recursive: true });
  });

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  function makeService() {
    return new BookDockPathsService({ get: (key: string) => (key === 'storage.bookDockPath' ? dock : undefined) } as never);
  }

  it('removes the unit folder and the parent folders it leaves empty, but never the dock', async () => {
    const unit = join(dock, 'Brandon Sanderson', 'The Way of Kings');
    await mkdir(join(unit, '@eaDir'), { recursive: true });

    await removeLeftoverFolders(makeService(), { unitDirectory: unit, absolutePath: join(unit, 'book.m4b') });

    expect(await readdir(dock)).toEqual([]);
  });

  it('clears the disc folders inside a unit, junk files and all, then the unit and its empty parents', async () => {
    const unit = join(dock, 'Brandon Sanderson', 'The Way of Kings');
    await mkdir(join(unit, 'CD 1'), { recursive: true });
    await mkdir(join(unit, 'CD 2', 'Extras'), { recursive: true });
    await writeFile(join(unit, 'CD 1', '.DS_Store'), 'x');

    await removeLeftoverFolders(makeService(), { unitDirectory: unit, absolutePath: join(unit, 'CD 1', 'track01.mp3') }, [
      join(unit, 'CD 1', 'track01.mp3'),
      join(unit, 'CD 2', 'Extras', 'track01.mp3'),
    ]);

    expect(await readdir(dock)).toEqual([]);
  });

  it('keeps a disc folder that still holds a real file, and the unit above it', async () => {
    const unit = join(dock, 'Book');
    await mkdir(join(unit, 'CD 1'), { recursive: true });
    await mkdir(join(unit, 'CD 2'), { recursive: true });
    await writeFile(join(unit, 'CD 2', 'notes.txt'), 'x');

    await removeLeftoverFolders(makeService(), { unitDirectory: unit, absolutePath: join(unit, 'CD 1', 'track01.mp3') }, [
      join(unit, 'CD 1', 'track01.mp3'),
      join(unit, 'CD 2', 'track01.mp3'),
    ]);

    expect(await readdir(unit)).toEqual(['CD 2']);
  });

  it('tidies the folder a single file sat in', async () => {
    const folder = join(dock, 'Loose');
    await mkdir(folder);

    await removeLeftoverFolders(makeService(), { unitDirectory: null, absolutePath: join(folder, 'book.epub') });

    expect(await readdir(dock)).toEqual([]);
  });

  it('leaves a folder that still holds a real file', async () => {
    const unit = join(dock, 'Book');
    await mkdir(unit);
    await writeFile(join(unit, 'book-sample.epub'), 'x');

    await removeLeftoverFolders(makeService(), { unitDirectory: unit, absolutePath: join(unit, 'book.epub') });

    expect(await readdir(unit)).toEqual(['book-sample.epub']);
  });

  it('stops at a library dock folder and leaves it in place', async () => {
    const libraryDock = join(dock, '_libraries', 'Fantasy');
    const unit = join(libraryDock, 'Brandon Sanderson', 'The Way of Kings');
    await mkdir(unit, { recursive: true });

    await removeLeftoverFolders(makeService(), { unitDirectory: unit, absolutePath: join(unit, 'book.m4b') });

    expect(await readdir(libraryDock)).toEqual([]);
    expect(await readdir(join(dock, '_libraries'))).toEqual(['Fantasy']);
  });

  it('keeps a library dock folder when a loose file sat directly in it', async () => {
    const libraryDock = join(dock, '_libraries', 'Fantasy');
    await mkdir(libraryDock, { recursive: true });

    await removeLeftoverFolders(makeService(), { unitDirectory: null, absolutePath: join(libraryDock, 'book.epub') });

    expect(await readdir(join(dock, '_libraries'))).toEqual(['Fantasy']);
  });

  it('never removes the _libraries folder', async () => {
    const libraries = join(dock, '_libraries');
    await mkdir(libraries);

    await removeLeftoverFolders(makeService(), { unitDirectory: null, absolutePath: join(libraries, 'book.epub') });

    expect(await readdir(dock)).toEqual(['_libraries']);
  });
  describe('cover and metadata files left without a book', () => {
    it('removes them with the book folder and the author folder it leaves empty', async () => {
      const unit = join(dock, '_libraries', 'Fantasy', 'Brandon Sanderson', 'The Way of Kings');
      await mkdir(unit, { recursive: true });
      await writeFile(join(unit, 'cover.jpg'), 'x');
      await writeFile(join(unit, 'metadata.json'), '{}');
      await writeFile(join(unit, 'metadata.opf'), 'x');
      await writeFile(join(unit, '.DS_Store'), 'x');

      await removeLeftoverFolders(makeService(), { unitDirectory: unit, absolutePath: join(unit, 'book.m4b') });

      expect(await readdir(join(dock, '_libraries', 'Fantasy'))).toEqual([]);
    });

    it('also tidies the folder of a unit that did not own it', async () => {
      const folder = join(dock, 'Author', 'Book');
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, 'Cover.JPG'), 'x');

      await removeLeftoverFolders(makeService(), { unitDirectory: null, absolutePath: join(folder, 'book.epub') });

      expect(await readdir(dock)).toEqual([]);
    });

    it('keeps them while a book file is still in the folder', async () => {
      const unit = join(dock, 'Book');
      await mkdir(unit);
      await writeFile(join(unit, 'cover.jpg'), 'x');
      await writeFile(join(unit, 'book.pdf'), 'x');

      await removeLeftoverFolders(makeService(), { unitDirectory: unit, absolutePath: join(unit, 'book.epub') });

      expect((await readdir(unit)).sort()).toEqual(['book.pdf', 'cover.jpg']);
    });

    it('keeps everything when any other file is there', async () => {
      const unit = join(dock, 'Book');
      await mkdir(unit);
      await writeFile(join(unit, 'cover.jpg'), 'x');
      await writeFile(join(unit, 'map.jpg'), 'x');

      await removeLeftoverFolders(makeService(), { unitDirectory: unit, absolutePath: join(unit, 'book.epub') });

      expect((await readdir(unit)).sort()).toEqual(['cover.jpg', 'map.jpg']);
    });

    it('keeps everything when a subfolder is there', async () => {
      const unit = join(dock, 'Book');
      await mkdir(join(unit, 'Extras'), { recursive: true });
      await writeFile(join(unit, 'cover.jpg'), 'x');

      await removeLeftoverFolders(makeService(), { unitDirectory: unit, absolutePath: join(unit, 'book.epub') });

      expect((await readdir(unit)).sort()).toEqual(['Extras', 'cover.jpg']);
    });

    it('never sweeps the dock folder a loose file sat in', async () => {
      const libraryDock = join(dock, '_libraries', 'Fantasy');
      await mkdir(libraryDock, { recursive: true });
      await writeFile(join(libraryDock, 'cover.jpg'), 'x');
      await writeFile(join(dock, 'metadata.json'), '{}');

      await removeLeftoverFolders(makeService(), { unitDirectory: null, absolutePath: join(libraryDock, 'book.epub') });
      await removeLeftoverFolders(makeService(), { unitDirectory: null, absolutePath: join(dock, 'book.epub') });

      expect(await readdir(libraryDock)).toEqual(['cover.jpg']);
      expect((await readdir(dock)).sort()).toEqual(['_libraries', 'metadata.json']);
    });
  });
});

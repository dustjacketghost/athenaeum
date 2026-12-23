import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { BookDockFileRow } from '../../db/schema';
import { BookDockOriginalsService } from './book-dock-originals.service';

const epub = { sourcePath: '/dock/Ebooks/Marsh, L/hollow tide.epub', destPath: '/library/Hollow Tide.epub', format: 'epub', role: 'content' };
const m4b = { sourcePath: '/dock/Ebooks/Marsh, L/HollowTide.m4b', destPath: '/library/Hollow Tide.m4b', format: 'm4b', role: 'content' };

const rowOf = (file: { sourcePath: string }) =>
  ({ id: 3, absolutePath: file.sourcePath, embeddedMetadata: { title: 'From the dock' } }) as BookDockFileRow;

describe('BookDockOriginalsService', () => {
  const originals = { record: vi.fn() };
  const metadata = { readFileDetails: vi.fn() };
  const paths = { root: vi.fn() };
  const service = new BookDockOriginalsService(originals as never, metadata as never, paths as never);

  beforeEach(() => {
    vi.resetAllMocks();
    paths.root.mockResolvedValue('/dock');
  });

  it('keeps the name and folder each file had, and what the dock read from the main one', async () => {
    metadata.readFileDetails.mockResolvedValue({ title: 'Hollow Tide (Unabridged)' });
    const cover = { ...epub, sourcePath: '/dock/Ebooks/Marsh, L/cover.jpg', role: 'cover' };
    const captured = await service.capture(rowOf(epub), [epub, m4b, cover], []);
    expect(metadata.readFileDetails).toHaveBeenCalledExactlyOnceWith(m4b.sourcePath, 'm4b');
    expect(captured).toEqual([
      {
        filedPath: '/library/Hollow Tide.epub',
        fileName: 'hollow tide.epub',
        folder: 'Ebooks/Marsh, L',
        format: 'epub',
        fileMetadata: { title: 'From the dock' },
        absMetadata: null,
      },
      {
        filedPath: '/library/Hollow Tide.m4b',
        fileName: 'HollowTide.m4b',
        folder: 'Ebooks/Marsh, L',
        format: 'm4b',
        fileMetadata: { title: 'Hollow Tide (Unabridged)' },
        absMetadata: null,
      },
    ]);
  });

  it('keeps Audiobookshelf details apart from what the file itself says', async () => {
    metadata.readFileDetails.mockResolvedValue({ title: 'track one' });
    const captured = await service.capture(rowOf(m4b), [m4b], ['/dock/Ebooks/Marsh, L/metadata.json']);
    expect(captured).toMatchObject([{ fileMetadata: { title: 'track one' }, absMetadata: { title: 'From the dock' } }]);
  });

  it('does not say the same thing twice when Audiobookshelf added nothing', async () => {
    metadata.readFileDetails.mockResolvedValue({ title: 'From the dock' });
    const captured = await service.capture(rowOf(m4b), [m4b], ['/dock/Ebooks/Marsh, L/metadata.json']);
    expect(captured).toMatchObject([{ fileMetadata: { title: 'From the dock' }, absMetadata: null }]);
  });

  it('reads only the first track, and leaves the folder out for a loose or library dock file', async () => {
    const track = (name: string) => ({ ...m4b, format: 'mp3', sourcePath: `/dock/_libraries/Fiction/${name}`, destPath: `/library/${name}` });
    const captured = await service.capture(rowOf(track('01.mp3')), [track('01.mp3'), track('02.mp3')], []);
    expect(metadata.readFileDetails).not.toHaveBeenCalled();
    expect(captured).toMatchObject([
      { folder: null, fileMetadata: { title: 'From the dock' } },
      { folder: null, fileMetadata: null },
    ]);
  });

  it('reads the file itself when the library kept another format than the one the dock read', async () => {
    metadata.readFileDetails.mockResolvedValue({ title: 'Hollow Tide (Unabridged)' });
    const captured = await service.capture(rowOf(epub), [m4b], [epub.sourcePath]);
    expect(captured).toMatchObject([{ format: 'm4b', fileMetadata: { title: 'Hollow Tide (Unabridged)' }, absMetadata: null }]);
  });

  it('never fails the filing', async () => {
    const warn = vi.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
    paths.root.mockRejectedValue(new Error('dock is away'));
    await expect(service.capture(rowOf(epub), [epub], [])).resolves.toEqual([]);
    originals.record.mockRejectedValue(new Error('database is away'));
    await expect(service.save(3, [])).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[1]![0]).toContain('[book_dock.save_originals] [fail] fileId=3');
  });
});

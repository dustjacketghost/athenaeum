import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { BookDockFileRow } from '../../db/schema';
import { BookDockOriginalsService } from './book-dock-originals.service';

const row = { id: 3, embeddedMetadata: { title: 'From the dock' } } as BookDockFileRow;
const epub = { sourcePath: '/dock/Ebooks/Marsh, L/hollow tide.epub', destPath: '/library/Hollow Tide.epub', format: 'epub', role: 'content' };
const m4b = { sourcePath: '/dock/Ebooks/Marsh, L/HollowTide.m4b', destPath: '/library/Hollow Tide.m4b', format: 'm4b', role: 'content' };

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
    await service.record(row, [epub, m4b, { ...epub, sourcePath: '/dock/Ebooks/Marsh, L/cover.jpg', role: 'cover' }], []);
    expect(metadata.readFileDetails).toHaveBeenCalledExactlyOnceWith('/library/Hollow Tide.m4b', 'm4b');
    expect(originals.record).toHaveBeenCalledWith([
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
    await service.record(row, [m4b], ['/dock/Ebooks/Marsh, L/metadata.json']);
    expect(originals.record.mock.calls[0]![0]).toMatchObject([{ fileMetadata: { title: 'track one' }, absMetadata: { title: 'From the dock' } }]);
  });

  it('does not say the same thing twice when Audiobookshelf added nothing', async () => {
    metadata.readFileDetails.mockResolvedValue({ title: 'From the dock' });
    await service.record(row, [m4b], ['/dock/Ebooks/Marsh, L/metadata.json']);
    expect(originals.record.mock.calls[0]![0]).toMatchObject([{ fileMetadata: { title: 'From the dock' }, absMetadata: null }]);
  });

  it('reads only the first track, and leaves the folder out for a loose or library dock file', async () => {
    const track = (name: string) => ({ ...m4b, format: 'mp3', sourcePath: `/dock/_libraries/Fiction/${name}`, destPath: `/library/${name}` });
    await service.record(row, [track('01.mp3'), track('02.mp3')], []);
    expect(metadata.readFileDetails).not.toHaveBeenCalled();
    expect(originals.record.mock.calls[0]![0]).toMatchObject([
      { folder: null, fileMetadata: { title: 'From the dock' } },
      { folder: null, fileMetadata: null },
    ]);
  });

  it('never fails the filing', async () => {
    originals.record.mockRejectedValue(new Error('database is away'));
    const warn = vi.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
    await expect(service.record(row, [epub], [])).resolves.toBeUndefined();
    expect(warn.mock.calls[0]![0]).toContain('[book_dock.save_originals] [fail] fileId=3');
  });
});

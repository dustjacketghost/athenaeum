import { Injectable, Logger, Optional } from '@nestjs/common';
import type { AudiobookChapter } from '@bookorbit/types';

import {
  chapterProvenance,
  computeAudiobookManifestRevision,
  computeLayoutManifestRevision,
  computeAudiobookPositionsKey,
  computeChapterEditorRevision,
  isFileDerivedChapterSource,
  normalizeAudiobookChapters,
  audiobookLayout,
  playbackChapters,
  resolveStoredAudiobookChapters,
  sameAudiobookChapters,
} from '../../common/utils/audiobook-chapters.utils';
import { FileLockService, bookOperationLockKey } from '../../common/services/file-lock.service';
import { sanitizeLogValue } from '../../common/utils/log-sanitize.utils';
import { MetadataScoreService } from '../metadata-score/metadata-score.service';
import { AudiobookChaptersRepository, type ChapterMutationOptions } from './audiobook-chapters.repository';

type TrackRow = Omit<Awaited<ReturnType<AudiobookChaptersRepository['findTrackRows']>>[number], 'fileHash' | 'chapterWriteProvenance'>;

/** Fork: enough for the files of a large bulk write; the oldest are forgotten first. */
const MAX_CARRIED_REVISIONS = 20_000;

@Injectable()
export class AudiobookChaptersService {
  private readonly logger = new Logger(AudiobookChaptersService.name);
  /** Fork: each editor revision that our own rewrite of a file replaced, with the one that took its place. */
  private readonly carriedRevisions = new Map<string, string>();

  constructor(
    private readonly repo: AudiobookChaptersRepository,
    private readonly locks: FileLockService,
    @Optional() private readonly scores?: MetadataScoreService,
  ) {}

  /** Fork. A book's confidence score can count its audiobook chapters, so it is worked out again when they change. */
  private rescore(bookId: number): void {
    if (!this.scores) return;
    this.scores.calculateAndSave(bookId).catch((error: unknown) => {
      this.logger.warn(
        `[audiobook_chapters.rescore] [fail] bookId=${bookId} errorClass=${error instanceof Error ? error.name : 'UnknownError'} error="${sanitizeLogValue(error instanceof Error ? error.message : String(error))}" - could not refresh the confidence score`,
      );
    });
  }

  /**
   * The manifest revision clients are handed for this book right now, and the positions key it
   * maps to. Recording the pair is what lets a write naming this revision through later, after a
   * change that moved no audio.
   */
  async currentRevision(bookId: number, rows: readonly TrackRow[], required = false) {
    const layout = audiobookLayout(rows);
    const { files, tracks } = layout;
    if (tracks.length === 0) return null;
    const state = await this.repo.findChapterState(bookId);
    // Old downloads name the physical files, even when today's manifest plays just one.
    const legacyChapters = resolveStoredAudiobookChapters(state?.chapters, rows) ?? [];
    const legacyKey = computeAudiobookPositionsKey(files);
    await this.recordManifestRevision(bookId, computeAudiobookManifestRevision(files, legacyChapters), legacyKey, required);
    const chapters = layout.preferred ? (playbackChapters(state?.chapters, layout) ?? []) : legacyChapters;
    const revision = computeLayoutManifestRevision(tracks, chapters);
    const positionsKey = layout.preferred ? computeAudiobookPositionsKey(tracks) : legacyKey;
    return { revision, positionsKey, layout, legacyKey };
  }

  /**
   * Fork: whether a draft built on `expected` still fits `current`. Writing tags or chapters into a file
   * changes its hash, and so the revision, but moves no audio, so it must not read as someone else's edit.
   */
  isSameRevision(expected: string, current: string): boolean {
    const seen = new Set<string>();
    let revision: string | undefined = expected;
    while (revision !== undefined && !seen.has(revision)) {
      if (revision === current) return true;
      seen.add(revision);
      revision = this.carriedRevisions.get(revision);
    }
    return false;
  }

  /**
   * Fork: call under the book's lock before rewriting its files, then hand the result each file's new
   * hash before it is stored, so the revisions on both sides of the rewrite are known to be the same list.
   */
  async trackFileRewrites(bookId: number): Promise<(fileId: number, fileHash: string) => void> {
    const [state, rows] = await Promise.all([this.repo.findChapterState(bookId), this.repo.findTrackRows(bookId)]);
    const tracks = rows.map((row) => ({ ...row }));
    let revision = computeChapterEditorRevision(state, tracks);
    return (fileId, fileHash) => {
      const track = tracks.find((row) => row.id === fileId);
      if (!track) return;
      track.fileHash = fileHash;
      const next = computeChapterEditorRevision(state, tracks);
      this.carryRevision(revision, next);
      revision = next;
    };
  }

  /**
   * Fork: the same for a rename, which moves the files but leaves the audio alone. Tracks without a sort order
   * play in path order, so a rename that changes what plays when is a real change. Call under the book's lock.
   */
  async trackRename<T>(bookId: number, rename: () => Promise<T>): Promise<T> {
    const [state, before] = await Promise.all([this.repo.findChapterState(bookId), this.repo.findTrackRows(bookId)]);
    const result = await rename();
    const [newState, after] = await Promise.all([this.repo.findChapterState(bookId), this.repo.findTrackRows(bookId)]);
    const newPaths = new Map(after.map((row) => [row.id, row.absolutePath]));
    const moved = before.map((row) => ({ ...row, absolutePath: newPaths.get(row.id) ?? row.absolutePath }));
    const current = computeChapterEditorRevision(newState, after);
    const playback = (rows: typeof before) =>
      audiobookLayout(rows)
        .tracks.map((track) => track.id)
        .join();
    if (playback(before) === playback(after) && computeChapterEditorRevision(state, moved) === current)
      this.carryRevision(computeChapterEditorRevision(state, before), current);
    return result;
  }

  private carryRevision(from: string, to: string): void {
    if (from === to) return;
    this.carriedRevisions.delete(from);
    this.carriedRevisions.set(from, to);
    if (this.carriedRevisions.size > MAX_CARRIED_REVISIONS) this.carriedRevisions.delete(this.carriedRevisions.keys().next().value!);
  }

  private withCarriedRevision(options: ChapterMutationOptions | undefined): ChapterMutationOptions | undefined {
    const expected = options?.expectedRevision;
    if (expected === undefined) return options;
    return { ...options, isExpectedRevision: (current) => this.isSameRevision(expected, current) };
  }

  withWriteSnapshot<T>(bookId: number, write: (markWritten: () => Promise<void>) => Promise<T>): Promise<T> {
    return this.repo.withWriteSnapshot(bookId, write);
  }

  fileChapterHints(bookId: number) {
    return this.repo.findTrackRows(bookId);
  }

  /** Whether a position written against `revision` still lands on the same audio today. */
  async isPositionCompatible(bookId: number, revision: string, positionsKey: string, compatibleKeys: string[] = []): Promise<boolean> {
    const keys = [positionsKey, ...compatibleKeys];
    if (/^[0-9a-f]{64}$/.test(revision) && keys.some((key) => revision.startsWith(key.slice(0, 32)))) return true;
    const recorded = await this.repo.findPositionsKey(bookId, revision);
    return recorded != null && keys.includes(recorded);
  }

  /**
   * Records the revision clients hold right now, so a device that has not synced since keeps
   * syncing after the chapter write that is about to replace it.
   */
  async recordCurrentRevision(bookId: number, required = false): Promise<void> {
    try {
      await this.currentRevision(bookId, await this.repo.findTrackRows(bookId), required);
    } catch (error) {
      if (required) throw error;
      this.logRecordFailure(bookId, error);
    }
  }

  private async recordManifestRevision(bookId: number, revision: string, positionsKey: string, required = false): Promise<void> {
    try {
      await this.repo.recordManifestRevision(bookId, revision, positionsKey);
    } catch (error) {
      if (required) throw error;
      this.logRecordFailure(bookId, error);
      return;
    }
  }

  private logRecordFailure(bookId: number, error: unknown): void {
    const errorClass = error instanceof Error ? error.name : 'Error';
    const message = sanitizeLogValue(error instanceof Error ? error.message : String(error));
    this.logger.warn(
      `[audiobook_chapters.record_revision] [fail] bookId=${bookId} errorClass=${errorClass} error="${message}" - manifest revision not recorded`,
    );
  }

  /**
   * Stores chapters read from a book's audio files. An empty read clears only a list that itself
   * came from the files: chapters a provider, a migration or a person supplied are never erased by
   * a file that carries none. Callers have already dropped the write if chapters are locked.
   */
  async applyFileChapters(bookId: number, chapters: readonly AudiobookChapter[] | null): Promise<boolean> {
    return this.locks.withLock(bookOperationLockKey(bookId), async () => {
      const state = await this.repo.findChapterState(bookId);
      const current = state?.chapters?.length ? state.chapters : null;
      const next = chapters && chapters.length > 0 ? normalizeAudiobookChapters(chapters) : null;

      if (next === null && (current === null || !isFileDerivedChapterSource(state?.source))) return false;
      if (next !== null && current !== null && sameAudiobookChapters(next, normalizeAudiobookChapters(current))) return false;

      await this.recordCurrentRevision(bookId);
      await this.repo.writeChaptersWithVersions(
        bookId,
        {
          chapters: next,
          chaptersSource: next ? 'embedded' : null,
          chaptersUpdatedAt: new Date(),
          chaptersUpdatedBy: null,
        },
        [],
        { requireUnlocked: true },
      );
      this.rescore(bookId);
      return true;
    });
  }

  /**
   * Stores a list a person saved in the editor. The first save also keeps the list it replaces, so
   * what the files or a provider supplied can always be restored from the version history.
   */
  async saveEditedChapters(bookId: number, chapters: readonly AudiobookChapter[], userId: number, options?: ChapterMutationOptions): Promise<void> {
    await this.locks.withLock(bookOperationLockKey(bookId), () => this.saveVersioned(bookId, chapters, 'manual', userId, options));
  }

  /** Fork: the chapter editor's Protected badge. Held under the book's lock so it lands between saves, never inside one. */
  async setChaptersLocked(bookId: number, locked: boolean): Promise<void> {
    await this.locks.withLock(bookOperationLockKey(bookId), () => this.repo.setChaptersLocked(bookId, locked));
  }

  /** Stores a list a bulk lookup applied on someone's behalf, versioned like an edit so it can be undone. */
  async saveLookedUpChapters(
    bookId: number,
    chapters: readonly AudiobookChapter[],
    userId: number | null,
    options?: ChapterMutationOptions,
  ): Promise<void> {
    await this.locks.withLock(bookOperationLockKey(bookId), () => this.saveVersioned(bookId, chapters, 'provider', userId, options));
  }

  private async saveVersioned(
    bookId: number,
    chapters: readonly AudiobookChapter[],
    source: 'manual' | 'provider',
    userId: number | null,
    options?: ChapterMutationOptions,
  ): Promise<void> {
    const next = normalizeAudiobookChapters(chapters);
    const versions: Parameters<AudiobookChaptersRepository['writeChaptersWithVersions']>[2][number][] = [];
    versions.push({ chapters: next, source, createdBy: userId });

    await this.recordCurrentRevision(bookId);
    await this.repo.writeChaptersWithVersions(
      bookId,
      { chapters: next, ...chapterProvenance(next, source, userId) },
      versions,
      this.withCarriedRevision(options),
    );
    this.rescore(bookId);
  }

  /** The editor's "revert to automatic": whatever the files carry now, or nothing for the per-track list. */
  async restoreFileChapters(
    bookId: number,
    chapters: readonly AudiobookChapter[] | null,
    userId: number,
    options?: ChapterMutationOptions,
  ): Promise<void> {
    await this.locks.withLock(bookOperationLockKey(bookId), async () => {
      const next = chapters && chapters.length > 0 ? normalizeAudiobookChapters(chapters) : null;
      const versions: Parameters<AudiobookChaptersRepository['writeChaptersWithVersions']>[2][number][] = [];
      if (next) versions.push({ chapters: next, source: 'embedded', createdBy: userId });

      await this.recordCurrentRevision(bookId);
      await this.repo.writeChaptersWithVersions(
        bookId,
        { chapters: next, ...chapterProvenance(next, 'embedded') },
        versions,
        this.withCarriedRevision(options),
      );
      this.rescore(bookId);
    });
  }
}

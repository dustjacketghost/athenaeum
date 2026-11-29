import { BadRequestException } from '@nestjs/common';

import { AudiobookshelfApiConnector } from '../migration/adapters/audiobookshelf/audiobookshelf-api.connector';
import { parseAudiobookshelfConnectionConfig } from '../migration/adapters/audiobookshelf/audiobookshelf-connection-config';
import type {
  AudiobookshelfBookLibraryItemRecord,
  AudiobookshelfMediaProgressRecord,
  AudiobookshelfTimestamp,
} from '../migration/adapters/audiobookshelf/audiobookshelf-source.types';
import type { ExternalReadRecord } from './read-history-import.types';

const ITEM_BATCH_SIZE = 100;

/**
 * Reads the API key owner's own listening and reading progress from Audiobookshelf. Only progress and
 * the details needed to find each book are read: no files, covers or metadata are copied.
 */
export async function fetchAudiobookshelfHistory(
  serverUrl: string,
  apiKey: string,
  connector: AudiobookshelfApiConnector = new AudiobookshelfApiConnector(),
): Promise<ExternalReadRecord[]> {
  // Audiobookshelf usually runs on the same home network as BookOrbit, so a private address is expected.
  const config = parseAudiobookshelfConnectionConfig({ mode: 'api', baseUrl: serverUrl, apiToken: apiKey, allowPrivateNetwork: true });
  if (config.mode !== 'api') throw new BadRequestException('Audiobookshelf server address is required');

  await connector.getStatus(config);
  const owner = await connector.authorize(config);
  const { mediaProgress } = await connector.getUserDetails(config, owner.id);
  const bookProgress = mediaProgress.filter((progress) => progress.mediaItemType === 'book' && progress.libraryItemId);

  const itemIds = [...new Set(bookProgress.map((progress) => progress.libraryItemId!))];
  const items = new Map<string, AudiobookshelfBookLibraryItemRecord>();
  for (let offset = 0; offset < itemIds.length; offset += ITEM_BATCH_SIZE) {
    for (const item of await connector.getExpandedItems(config, itemIds.slice(offset, offset + ITEM_BATCH_SIZE))) {
      if (item.mediaType === 'book') items.set(item.id, item);
    }
  }

  const records: ExternalReadRecord[] = [];
  for (const progress of bookProgress) {
    const item = items.get(progress.libraryItemId!);
    if (!item) continue;
    const record = toRecord(progress, item);
    if (record) records.push(record);
  }
  return records;
}

export function toRecord(progress: AudiobookshelfMediaProgressRecord, item: AudiobookshelfBookLibraryItemRecord): ExternalReadRecord | null {
  const { book } = item;
  const finished = progress.isFinished === true;
  const percent = progressPercent(progress, book.duration ?? null);
  if (!finished && (percent === null || percent <= 0)) return null;

  const startedOn = toDateKey(progress.startedAt) ?? toDateKey(progress.createdAt);
  const finishedOn = finished ? toDateKey(progress.finishedAt) : null;
  const authors = book.authors?.length ? book.authors.map((author) => author.name) : splitAuthorName(book.authorName);
  return {
    key: `abs_${item.id}`,
    title: book.title ?? null,
    authors,
    isbns: book.isbn ? [book.isbn] : [],
    asin: book.asin ?? null,
    statusLabel: finished ? 'Finished' : `In progress (${Math.round(percent ?? 0)}%)`,
    status: finished ? 'read' : 'reading',
    reads: [{ startedOn: startedOn && finishedOn && finishedOn < startedOn ? null : startedOn, finishedOn }],
    progressPercent: finished ? 100 : percent,
    positionSeconds: !finished && progress.currentTime && progress.currentTime > 0 ? progress.currentTime : null,
    sourceRating: null,
  };
}

function progressPercent(progress: AudiobookshelfMediaProgressRecord, bookDuration: number | null): number | null {
  const duration = positive(progress.duration) ?? positive(bookDuration);
  const fromAudio =
    progress.currentTime != null && duration !== null
      ? (progress.currentTime / duration) * 100
      : progress.progress != null
        ? progress.progress * 100
        : null;
  const fromEbook = progress.ebookProgress != null ? progress.ebookProgress * 100 : null;
  const best = Math.max(fromAudio ?? -1, fromEbook ?? -1);
  if (best < 0 || !Number.isFinite(best)) return null;
  return Math.round(Math.min(100, best) * 10) / 10;
}

function positive(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function toDateKey(value: AudiobookshelfTimestamp | undefined): string | null {
  if (value == null || value === '' || value === 0) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
}

function splitAuthorName(value: string | null | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((author) => author.trim())
    .filter((author) => author.length > 0);
}

import { PERSONAL_RATING_STEP } from '@bookorbit/types';
import type {
  ReadHistoryImportMatchMethod,
  ReadHistoryImportOutcome,
  ReadHistoryImportRow,
  ReadHistoryImportSummary,
  ReadStatus,
} from '@bookorbit/types';

import { HardcoverImportFuzzyIndex } from '../hardcover/hardcover-import-fuzzy-index';
import type { ExternalReadRecord, ReadHistoryLocalBook } from './read-history-import.types';

/** Statuses an import may replace: none yet, or only a wish to read it. */
const OPEN_STATUSES = new Set<ReadStatus | null>([null, 'unread', 'want_to_read']);
/** Statuses a finished read from another app replaces: finished wins over anything unfinished. */
const UNFINISHED_STATUSES = new Set<ReadStatus | null>(['reading', 'rereading', 'on_hold', 'abandoned']);

interface Indexes {
  byIsbn: Map<string, ReadHistoryLocalBook[]>;
  byAsin: Map<string, ReadHistoryLocalBook[]>;
  byId: Map<number, ReadHistoryLocalBook>;
  fuzzy: HardcoverImportFuzzyIndex;
}

type Match = { book: ReadHistoryLocalBook; method: ReadHistoryImportMatchMethod } | { failure: 'unmatched' | 'skipped'; reason: string };

export class ReadHistoryImportPlanner {
  private readonly indexes: Indexes;

  constructor(books: ReadHistoryLocalBook[]) {
    this.indexes = {
      byIsbn: new Map(),
      byAsin: new Map(),
      byId: new Map(books.map((book) => [book.bookId, book])),
      fuzzy: new HardcoverImportFuzzyIndex(books),
    };
    for (const book of books) {
      for (const isbn of [book.isbn13, book.isbn10]) {
        const normalized = normalizeIsbn(isbn);
        if (normalized) push(this.indexes.byIsbn, normalized, book);
      }
      const asin = normalizeAsin(book.audibleId);
      if (asin) push(this.indexes.byAsin, asin, book);
    }
  }

  async plan(records: ExternalReadRecord[]): Promise<ReadHistoryImportRow[]> {
    const rows: ReadHistoryImportRow[] = [];
    for (const record of records) rows.push(await this.planRow(record));
    return rows;
  }

  private async planRow(record: ExternalReadRecord): Promise<ReadHistoryImportRow> {
    const latest = record.reads.at(-1) ?? null;
    const base = {
      key: record.key,
      sourceTitle: record.title,
      sourceAuthors: record.authors,
      sourceStatusLabel: record.statusLabel,
      importedStatus: record.status,
      startedOn: latest?.startedOn ?? null,
      finishedOn: record.status === 'read' || record.status === 'abandoned' ? (latest?.finishedOn ?? null) : null,
      reads: record.reads,
      progressPercent: record.progressPercent,
      sourceRating: record.sourceRating,
      rating: toStoredRating(record.sourceRating),
    };
    const empty = {
      localBookId: null,
      localTitle: null,
      localAuthors: [],
      localStatus: null,
      matchMethod: null,
      setsStatus: false,
      setsProgress: false,
      setsRating: false,
    };

    if (!record.status && base.rating === null) {
      return { ...base, ...empty, outcome: 'skipped', reason: 'No reading status or rating to import' };
    }

    const match = await this.findMatch(record);
    if ('failure' in match) return { ...base, ...empty, outcome: match.failure, reason: match.reason };

    const { book, method } = match;
    const setsStatus = decideStatus(record.status, book.status);
    const resultingStatus = setsStatus ? record.status : book.status;
    const setsProgress =
      record.progressPercent !== null &&
      record.progressPercent > 0 &&
      (resultingStatus === 'reading' || resultingStatus === 'on_hold') &&
      book.primaryFileId !== null &&
      (book.progress === null || book.progress <= 0);
    const setsRating = base.rating !== null && book.rating === null;

    let outcome: ReadHistoryImportOutcome = 'will_update';
    let reason = describe(setsStatus, setsProgress, setsRating, record.status, book.status);
    if (!setsStatus && !setsProgress && !setsRating) {
      outcome = 'up_to_date';
      reason = keptReason(record.status, book.status);
    } else if (method === 'title_author') {
      outcome = 'needs_review';
      reason = `Matched on title and author only. ${reason}`;
    }

    return {
      ...base,
      localBookId: book.bookId,
      localTitle: book.title,
      localAuthors: book.authors,
      localStatus: book.status,
      matchMethod: method,
      outcome,
      reason,
      setsStatus,
      setsProgress,
      setsRating,
    };
  }

  private async findMatch(record: ExternalReadRecord): Promise<Match> {
    const asin = normalizeAsin(record.asin);
    if (asin) {
      const found = unique(this.indexes.byAsin.get(asin));
      if (found === 'ambiguous') return { failure: 'skipped', reason: 'More than one BookOrbit book has this ASIN' };
      if (found) return { book: found, method: 'asin' };
    }
    for (const isbn of record.isbns.map(normalizeIsbn)) {
      if (!isbn) continue;
      const found = unique(this.indexes.byIsbn.get(isbn));
      if (found === 'ambiguous') return { failure: 'skipped', reason: 'More than one BookOrbit book has this ISBN' };
      if (found) return { book: found, method: 'isbn' };
    }
    const fuzzy = await this.indexes.fuzzy.findMatch(record.title, record.authors);
    const book = fuzzy ? this.indexes.byId.get(fuzzy.book.bookId) : undefined;
    if (book) return { book, method: 'title_author' };
    return { failure: 'unmatched', reason: 'No matching book in your BookOrbit library' };
  }
}

export function decideStatus(imported: ExternalReadRecord['status'], local: ReadStatus | null): boolean {
  if (!imported) return false;
  if (imported === 'want_to_read') return local === null || local === 'unread';
  if (OPEN_STATUSES.has(local)) return true;
  return imported === 'read' && UNFINISHED_STATUSES.has(local);
}

function describe(
  setsStatus: boolean,
  setsProgress: boolean,
  setsRating: boolean,
  imported: ExternalReadRecord['status'],
  local: ReadStatus | null,
): string {
  const parts: string[] = [];
  if (setsStatus) parts.push(imported === 'read' && UNFINISHED_STATUSES.has(local) ? 'Marks it finished (finished wins)' : 'Sets the reading status');
  if (setsProgress) parts.push('sets progress');
  if (setsRating) parts.push('adds the rating');
  const text = parts.join(', ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

function keptReason(imported: ExternalReadRecord['status'], local: ReadStatus | null): string {
  if (local === 'read' || local === 'skimmed') return 'Already finished in BookOrbit';
  if (imported && local && local !== 'unread') return 'BookOrbit already has a status for this book';
  return 'Nothing new to import';
}

export function summarize(rows: ReadHistoryImportRow[]): ReadHistoryImportSummary {
  const summary: ReadHistoryImportSummary = {
    total: rows.length,
    willUpdate: 0,
    needsReview: 0,
    upToDate: 0,
    unmatched: 0,
    skipped: 0,
    statuses: 0,
    progress: 0,
    ratings: 0,
  };
  const counter: Record<ReadHistoryImportOutcome, keyof ReadHistoryImportSummary> = {
    will_update: 'willUpdate',
    needs_review: 'needsReview',
    up_to_date: 'upToDate',
    unmatched: 'unmatched',
    skipped: 'skipped',
  };
  for (const row of rows) {
    summary[counter[row.outcome]]++;
    if (row.outcome !== 'will_update') continue;
    if (row.setsStatus) summary.statuses++;
    if (row.setsProgress) summary.progress++;
    if (row.setsRating) summary.ratings++;
  }
  return summary;
}

/** Ratings are stored in eighth-star steps, so StoryGraph's quarter stars come over exactly. */
export function toStoredRating(rating: number | null): number | null {
  if (rating === null || !Number.isFinite(rating) || rating <= 0) return null;
  const steps = Math.round(rating / PERSONAL_RATING_STEP);
  return Math.min(5, Math.max(PERSONAL_RATING_STEP, steps * PERSONAL_RATING_STEP));
}

function unique(candidates: ReadHistoryLocalBook[] | undefined): ReadHistoryLocalBook | 'ambiguous' | null {
  if (!candidates || candidates.length === 0) return null;
  return candidates.length > 1 ? 'ambiguous' : candidates[0]!;
}

function push<K>(map: Map<K, ReadHistoryLocalBook[]>, key: K, book: ReadHistoryLocalBook): void {
  const current = map.get(key);
  if (!current) map.set(key, [book]);
  else if (!current.some((candidate) => candidate.bookId === book.bookId)) current.push(book);
}

function normalizeIsbn(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = value.replace(/[^0-9X]/gi, '').toUpperCase();
  if (normalized.length === 13) return normalized;
  if (normalized.length !== 10) return null;
  // Compared as ISBN-13, so a library holding one form still matches an export holding the other.
  const body = `978${normalized.slice(0, 9)}`;
  const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

function normalizeAsin(value: string | null | undefined): string | null {
  const normalized = value?.trim().toUpperCase() ?? '';
  return /^[A-Z0-9]{10}$/.test(normalized) ? normalized : null;
}

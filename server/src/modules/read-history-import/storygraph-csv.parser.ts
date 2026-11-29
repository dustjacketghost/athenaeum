import { createHash } from 'node:crypto';

import { BadRequestException } from '@nestjs/common';

import type { ExternalReadRecord } from './read-history-import.types';

const STATUS_MAP: Record<string, { status: ExternalReadRecord['status']; label: string }> = {
  read: { status: 'read', label: 'Read' },
  'currently-reading': { status: 'reading', label: 'Currently reading' },
  'did-not-finish': { status: 'abandoned', label: 'Did not finish' },
  paused: { status: 'on_hold', label: 'Paused' },
  'to-read': { status: 'want_to_read', label: 'To read' },
};

const REQUIRED_COLUMNS = ['Title', 'Read Status'];
const DATE_PATTERN = /(\d{4})[/-](\d{1,2})[/-](\d{1,2})/g;

/** Reads StoryGraph's library export (Manage Account > Export StoryGraph Library) into import records. */
export function parseStorygraphExport(csv: string): ExternalReadRecord[] {
  const table = parseCsv(csv.replace(/^\uFEFF/, ''));
  const header = table[0]?.map((cell) => cell.trim()) ?? [];
  const missing = REQUIRED_COLUMNS.filter((column) => !header.includes(column));
  if (missing.length > 0) {
    throw new BadRequestException('This does not look like a StoryGraph library export: the Title and Read Status columns are missing');
  }
  const column = (name: string) => header.indexOf(name);
  const titleAt = column('Title');
  const authorsAt = column('Authors');
  const isbnAt = column('ISBN/UID');
  const statusAt = column('Read Status');
  const lastReadAt = column('Last Date Read');
  const datesReadAt = column('Dates Read');
  const ratingAt = column('Star Rating');
  const cell = (row: string[], index: number) => (index >= 0 ? (row[index] ?? '').trim() : '');

  const records: ExternalReadRecord[] = [];
  const seenKeys = new Map<string, number>();
  for (const row of table.slice(1)) {
    const title = cell(row, titleAt);
    if (!title) continue;
    const authors = splitAuthors(cell(row, authorsAt));
    const isbn = normalizeIsbn(cell(row, isbnAt));
    const rawStatus = cell(row, statusAt).toLowerCase();
    const mapped = STATUS_MAP[rawStatus] ?? null;
    const reads = parseDatesRead(cell(row, datesReadAt));
    const lastRead = parseDate(cell(row, lastReadAt));
    if (mapped?.status === 'read' && !reads.some((read) => read.finishedOn) && lastRead) {
      reads.push({ startedOn: null, finishedOn: lastRead });
    }

    const baseKey = `sg_${createHash('sha1')
      .update(`${title.toLowerCase()}|${authors.join(',').toLowerCase()}|${isbn ?? ''}`)
      .digest('hex')
      .slice(0, 24)}`;
    const duplicate = seenKeys.get(baseKey) ?? 0;
    seenKeys.set(baseKey, duplicate + 1);

    records.push({
      key: duplicate === 0 ? baseKey : `${baseKey}_${duplicate}`,
      title,
      authors,
      isbns: isbn ? [isbn] : [],
      asin: null,
      statusLabel: mapped?.label ?? (rawStatus || 'No status'),
      status: mapped?.status ?? null,
      reads: reads.sort(compareReads),
      progressPercent: null,
      positionSeconds: null,
      sourceRating: parseRating(cell(row, ratingAt)),
    });
  }
  return records;
}

/** RFC 4180: quoted fields may hold commas, doubled quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field.length === 0) {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  row.push(field);
  if (row.some((value) => value.length > 0)) rows.push(row);
  return rows;
}

/**
 * StoryGraph writes each read as "start-end", with either side possibly blank, and separates reads with
 * commas. Dates use slashes, but dashed dates are accepted too, so a dash is only a range separator when
 * it sits outside a date.
 */
export function parseDatesRead(value: string): Array<{ startedOn: string | null; finishedOn: string | null }> {
  if (!value) return [];
  const reads: Array<{ startedOn: string | null; finishedOn: string | null }> = [];
  for (const entry of value.split(/[,;]/)) {
    const matches = [...entry.matchAll(DATE_PATTERN)];
    if (matches.length === 0) continue;
    const dates = matches.map((match) => toDateKey(match[1]!, match[2]!, match[3]!));
    if (matches.length >= 2) {
      reads.push(orderRead(dates[0] ?? null, dates[1] ?? null));
      continue;
    }
    const match = matches[0]!;
    const before = entry.slice(0, match.index).trim();
    const after = entry.slice(match.index! + match[0].length).trim();
    if (after.startsWith('-') && !before) reads.push({ startedOn: dates[0] ?? null, finishedOn: null });
    else reads.push({ startedOn: null, finishedOn: dates[0] ?? null });
  }
  return reads.filter((read) => read.startedOn || read.finishedOn);
}

function orderRead(first: string | null, second: string | null) {
  if (first && second && second < first) return { startedOn: second, finishedOn: first };
  return { startedOn: first, finishedOn: second };
}

function compareReads(left: { startedOn: string | null; finishedOn: string | null }, right: typeof left): number {
  return (left.finishedOn ?? left.startedOn ?? '').localeCompare(right.finishedOn ?? right.startedOn ?? '');
}

export function parseDate(value: string): string | null {
  const match = [...value.matchAll(DATE_PATTERN)][0];
  return match ? toDateKey(match[1]!, match[2]!, match[3]!) : null;
}

function toDateKey(year: string, month: string, day: string): string | null {
  const m = Number(month);
  const d = Number(day);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const key = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const date = new Date(`${key}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== key ? null : key;
}

function parseRating(value: string): number | null {
  if (!value) return null;
  const rating = Number(value);
  return Number.isFinite(rating) && rating > 0 && rating <= 5 ? rating : null;
}

function splitAuthors(value: string): string[] {
  return value
    .split(',')
    .map((author) => author.trim())
    .filter((author) => author.length > 0);
}

/** The column holds an ISBN for most books and StoryGraph's own id for the rest. */
function normalizeIsbn(value: string): string | null {
  if (!/^[0-9Xx\-\s]+$/.test(value)) return null;
  const normalized = value.replace(/[^0-9X]/gi, '').toUpperCase();
  return normalized.length === 10 || normalized.length === 13 ? normalized : null;
}

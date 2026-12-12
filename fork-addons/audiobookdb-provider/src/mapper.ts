import type { AbdbBook, AbdbCredit, AbdbImage, AbdbNamed, AbdbRelease } from './audiobookdb-types.ts';

export const SITE_URL = 'https://audiobookdb.org';
const IMAGE_HOST = 'cdn.audiobookdb.org';

/** One book in the shape BookOrbit's external provider contract reads. */
export interface ProviderBook {
  providerId: string;
  title: string;
  mediaType: 'audiobook';
  subtitle?: string;
  authors?: string[];
  narrators?: string[];
  description?: string;
  publisher?: string;
  publishedDate?: string;
  publishedYear?: string;
  languageCode?: string;
  genres?: string[];
  series?: { series: string; sequence?: string }[];
  cover?: string;
  url: string;
}

const LANGUAGE_CODES: Record<string, string> = {
  english: 'en',
  german: 'de',
  french: 'fr',
  spanish: 'es',
  italian: 'it',
  portuguese: 'pt',
  dutch: 'nl',
  swedish: 'sv',
  danish: 'da',
  norwegian: 'no',
  finnish: 'fi',
  polish: 'pl',
  russian: 'ru',
  japanese: 'ja',
  chinese: 'zh',
  korean: 'ko',
};

/**
 * One release of a book as a match. Ids are release ids: a release is one recording, with its own
 * narrators, publisher and date, which is what an audiobook file in a library is.
 */
export function toProviderBook(book: AbdbBook, release: AbdbRelease): ProviderBook | null {
  const providerId = text(release.id);
  const title = text(book.title);
  if (!providerId || !title) return null;

  const releaseDate = isoDate(release.releaseDate);
  const match: ProviderBook = {
    providerId,
    title,
    mediaType: 'audiobook',
    url: `${SITE_URL}/releases/${encodeURIComponent(providerId)}`,
  };
  assign(match, 'subtitle', text(book.subtitle));
  assign(match, 'authors', nonEmpty(creditNames(list(book.people), 'Author')));
  assign(match, 'narrators', nonEmpty(creditNames(list(release.people), 'Narrator')));
  assign(match, 'description', plainText(book.description));
  assign(match, 'publisher', publisherName(release));
  assign(match, 'publishedDate', releaseDate);
  assign(match, 'publishedYear', releaseDate?.slice(0, 4));
  assign(match, 'languageCode', languageCode(release.language?.name));
  assign(match, 'genres', nonEmpty(dedupe(list(book.genres).map((genre) => text(genre?.title) ?? text(genre?.name)))));
  assign(match, 'series', nonEmpty(seriesEntries(book)));
  assign(match, 'cover', coverUrl([release.coverImage, release.image, ...list(release.images), book.coverImage, book.image, ...list(book.images)]));
  return match;
}

/** A book's releases that belong to it, in AudiobookDB's order, without repeats. */
export function releasesOf(book: AbdbBook): AbdbRelease[] {
  const bookId = text(book.id);
  const seen = new Set<string>();
  const releases: AbdbRelease[] = [];
  for (const release of list(book.releases)) {
    const id = text(release?.id);
    if (!id || seen.has(id)) continue;
    const parent = text(release.book?.id);
    if (parent && bookId && parent !== bookId) continue;
    seen.add(id);
    releases.push(release);
  }
  return releases;
}

function creditNames(people: AbdbCredit[], role: string): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const credit of people) {
    if (credit?.role?.name !== role) continue;
    const name = text(credit.person?.name);
    if (!name) continue;
    const key = text(credit.person?.id) ?? name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

function publisherName(release: AbdbRelease): string | undefined {
  const candidates: (AbdbNamed | null | undefined)[] = [...list(release.publishers), release.publisher];
  for (const publisher of candidates) {
    const name = text(publisher?.creditedName) ?? text(publisher?.name);
    if (name) return name;
  }
  return undefined;
}

function seriesEntries(book: AbdbBook): { series: string; sequence?: string }[] {
  return list(book.series).flatMap((entry) => {
    const name = text(entry?.series?.title);
    if (!name) return [];
    const position = entry.position;
    const sequence = position && position.status !== 'absent' ? text(position.label) : undefined;
    return [sequence ? { series: name, sequence } : { series: name }];
  });
}

/**
 * AudiobookDB serves sized copies under each image's address; the bare address is not an image.
 * Only its own image host is trusted, since the address comes from the API.
 */
function coverUrl(images: (AbdbImage | null | undefined)[]): string | undefined {
  for (const image of images) {
    const raw = text(image?.url);
    if (!raw) continue;
    const base = /^https?:\/\//i.test(raw) ? raw : `https://${IMAGE_HOST}/${raw.replace(/^\/+/, '')}`;
    let url: URL;
    try {
      url = new URL(base.replace(/\/+$/, ''));
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== IMAGE_HOST) continue;
    url.pathname = url.pathname.replace(/\/(small|medium|large)\.jpg$/i, '') + '/large.jpg';
    return url.toString();
  }
  return undefined;
}

function languageCode(name: string | null | undefined): string | undefined {
  const key = text(name)?.toLowerCase();
  if (!key) return undefined;
  if (/^[a-z]{2}$/.test(key)) return key;
  return LANGUAGE_CODES[key];
}

function isoDate(value: string | null | undefined): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(value) ?? '');
  if (!match) return undefined;
  const [, year, month, day] = match;
  const parsed = new Date(`${year}-${month}-${day}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? undefined : `${year}-${month}-${day}`;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Descriptions can carry HTML. BookOrbit wants plain text with paragraphs kept. */
export function plainText(value: string | null | undefined): string | undefined {
  const raw = text(value)?.slice(0, 200_000);
  if (!raw) return undefined;
  const result = stripTags(raw.replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, '\n\n'))
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
      if (code[0] === '#') {
        const point = code[1]?.toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
        return Number.isInteger(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
      }
      return ENTITIES[code.toLowerCase()] ?? entity;
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return result ? result.slice(0, 50_000) : undefined;
}

/**
 * Drops tags in one linear pass. Nesting is counted, so a tag split around another (`<scr<b>ipt>`)
 * goes whole, and brackets inside quoted attribute values do not count. A `<` with no `>` anywhere after it is ordinary text.
 */
function stripTags(value: string): string {
  const lastClose = value.lastIndexOf('>');
  let out = '';
  let depth = 0;
  let quote: string | null = null;
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (depth > 0 && quote) {
      if (char === quote) quote = null;
    } else if (depth > 0 && (char === '"' || char === "'")) quote = char;
    else if (char === '<' && index < lastClose) depth++;
    else if (char === '>' && depth > 0) depth--;
    else if (depth === 0) out += char;
  }
  return out;
}

/** AudiobookDB omits empty relations; anything that is not a list is treated as none. */
function list<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function dedupe(values: (string | undefined)[]): string[] {
  return [...new Set(values.filter((value): value is string => value !== undefined))];
}

function nonEmpty<T>(values: T[]): T[] | undefined {
  return values.length > 0 ? values : undefined;
}

function assign<K extends keyof ProviderBook>(target: ProviderBook, key: K, value: ProviderBook[K] | undefined): void {
  if (value !== undefined) target[key] = value;
}

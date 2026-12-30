import { normalizeTitleText } from '../../common/text-match/title-match';

const STOP_WORDS = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'in', 'to', 'for', 'by', 'at', 'on', 'is', 'it']);
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

const NUMBER = String.raw`\d{1,3}(?:\.\d{1,2})?`;
const MARKER = String.raw`(?:(?:book|bk|volume|vol)\b[.\s]*(${NUMBER}|${NUMBER_WORDS.slice(1).join('|')})|#\s*(${NUMBER}))`;
const LEADING_MARKER = new RegExp(String.raw`^${MARKER}(?![\w.]|\s*(?:[-–&]|and\b|to\b)\s*\d)[\s,.]*`, 'i');
const TRAILING_MARKER = new RegExp(String.raw`(?:^|[\s,]+)${MARKER}$`, 'i');
const NUMBER_ONLY = new RegExp(`^${NUMBER}$`);
const LEADING_LIST_NUMBER = /^(\d{1,3})\.\s+(?=\S)/;
const ASIDE = /\(([^()]*)\)|\[([^[\]]*)\]|\{([^{}]*)\}/g;
const ASIDE_TRAILING_NUMBER = new RegExp(String.raw`^(.*\p{L}.*?)[\s,]+(${NUMBER})$`, 'u');
const SEGMENT_BREAK = /:\s+|\s*[-–—]\s+/;
/** The end of "Volume 1 & 2" or "Books 1 - 3" with its last number taken away: a bind-up, not one volume. */
const RANGE_START = /\d\s*(?:[-–—&+]|and|to)?$/i;
/** The whole piece has to be the note, since a title can hold the same words: "A Novel Obsession". */
const EDITION_NOTE = /^(?:(?:un)?abridged(?: \w+)?|.*\bedition|a novel(?:la)?)$/i;
/** Libraries that sort by title save "The Wandering Inn" as "Wandering Inn, The". */
const MOVED_ARTICLE = /^(.+),\s*(the|an?)$/i;
const YEAR = /^(?:19|20)\d{2}$/;
/** File tags have no length limit, and the patterns above slow down sharply on very long text. */
const MAX_TITLE_LENGTH = 500;

/** What a title says once its series, volume number and bracketed notes are told apart. */
export interface TitleReading {
  title: string;
  /** What stood before the title, such as "Harry Potter" in "Harry Potter - 4 - The Goblet of Fire". */
  prefix: string | null;
  /** The piece after the first, when nothing in the text says which of the two is the title. */
  second: string | null;
  series: string[];
  /** Bracketed text without a number, which may name a series or may only be a note. */
  notes: string[];
  volumes: string[];
  years: number[];
}

/** Falls back to every token when filtering leaves none, so a title such as "It" or "V." can still match itself. */
export function matchTokens(value: string): Set<string> {
  const tokens = normalizeTitleText(value).split(' ').filter(Boolean);
  const significant = tokens.filter((token) => (token.length > 1 || /^\p{N}$/u.test(token)) && !STOP_WORDS.has(token));
  return new Set(significant.length > 0 ? significant : tokens);
}

export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  // An empty side has nothing comparable, which is no evidence that the two values agree.
  if (a.size === 0 || b.size === 0) return 0;
  const shared = [...a].filter((token) => b.has(token)).length;
  return shared / (a.size + b.size - shared);
}

export function isSubset(part: ReadonlySet<string>, whole: ReadonlySet<string>): boolean {
  return part.size > 0 && [...part].every((token) => whole.has(token));
}

/** Kept as text, because 5.10 and 5.1 are two different places in a series. */
export function normalizeVolume(value: string): string {
  const word = NUMBER_WORDS.indexOf(value.toLowerCase());
  if (word > 0) return String(word);
  return value
    .trim()
    .replace(/^0+(?=\d)/, '')
    .replace(/\.0+$/, '');
}

/** A series name without its bracketed notes, so "Harry Potter (Full-Cast Editions)" reads as the series. */
export function withoutAsides(value: string): string {
  return tidy(value.replace(ASIDE, ' ')) || value.trim();
}

/** `isAuthor` names the pieces to skip, since file names often carry the author beside the title. */
export function readTitle(raw: string, isAuthor: (segment: string) => boolean = () => false): TitleReading {
  const reading: TitleReading = { title: '', prefix: null, second: null, series: [], notes: [], volumes: [], years: [] };
  const text = tidy(raw.slice(0, MAX_TITLE_LENGTH).replace(/_/g, ' '));
  const body = text.replace(ASIDE, (_match, round?: string, square?: string, curly?: string) => {
    readAside(tidy(round ?? square ?? curly ?? ''), reading);
    return ' ';
  });

  const pieces = tidy(body)
    .split(SEGMENT_BREAK)
    .map(tidy)
    .filter(Boolean)
    .map((piece) => piece.replace(MOVED_ARTICLE, '$2 $1'));
  const named = pieces.filter((piece) => !isAuthor(piece));
  const titled = named.filter((piece) => !EDITION_NOTE.test(piece));
  const segments = titled.length > 0 ? titled : named.length > 0 ? named : pieces;

  const before: string[] = [];
  const after: string[] = [];
  let numbered = false;
  for (const segment of segments) {
    const { text: rest, volume, leading } = takeVolume(segment, segments.length > 1);
    if (volume !== null) reading.volumes.push(volume);
    if (rest) (numbered || leading ? after : before).push(rest);
    if (volume !== null) numbered = true;
  }

  if (after.length > 0) {
    reading.title = after[0]!;
    reading.prefix = before[0] ?? null;
    if (reading.prefix) reading.series.push(reading.prefix);
  } else if (before.length > 0) {
    reading.title = before[0]!;
    if (numbered && before.length > 1) reading.series.push(before[before.length - 1]!);
    else if (numbered) reading.series.push(before[0]!);
    else reading.second = before[1] ?? null;
  } else {
    reading.title = text;
  }
  return reading;
}

function takeVolume(segment: string, hasOthers: boolean): { text: string; volume: string | null; leading: boolean } {
  if (hasOthers && NUMBER_ONLY.test(segment)) return { text: '', volume: normalizeVolume(segment), leading: false };
  const listed = LEADING_LIST_NUMBER.exec(segment);
  if (listed) return { text: segment.slice(listed[0].length), volume: normalizeVolume(listed[1]!), leading: true };
  const leading = LEADING_MARKER.exec(segment);
  if (leading) return { text: tidy(segment.slice(leading[0].length)), volume: normalizeVolume((leading[1] ?? leading[2])!), leading: true };
  const trailing = TRAILING_MARKER.exec(segment);
  if (trailing) return { text: tidy(segment.slice(0, trailing.index)), volume: normalizeVolume((trailing[1] ?? trailing[2])!), leading: false };
  return { text: segment, volume: null, leading: false };
}

function readAside(aside: string, reading: TitleReading): void {
  if (!aside) return;
  if (YEAR.test(aside)) {
    reading.years.push(Number(aside));
    return;
  }
  const marked = takeVolume(aside, false);
  const trailing = marked.volume === null ? ASIDE_TRAILING_NUMBER.exec(aside) : null;
  const bare = trailing && !RANGE_START.test(trailing[1]!) ? trailing : null;
  const volume = marked.volume ?? (bare ? normalizeVolume(bare[2]!) : null);
  const name = bare ? tidy(bare[1]!) : marked.text;
  if (volume === null) {
    reading.notes.push(aside);
    return;
  }
  reading.volumes.push(volume);
  if (name) reading.series.push(name);
}

function tidy(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .replace(/^[\s,]+|[\s,]+$/g, '')
    .trim();
}

import { foldTextForComparison, normalizeTitleText } from '../../../common/text-match/title-match';
import { parseSpiceGenre } from '../../../common/romance-io/spice-genre';

export interface BookToMatch {
  title: string;
  authors: string[];
}

export interface RomanceIoRecord extends BookToMatch {
  id: string;
  spice: { level: number; label: string } | null;
}

/** Without what a title carries in brackets: "Velvet Nights (Night Court, #1)" is "Velvet Nights". */
function withoutBrackets(title: string): string {
  return title.replace(/\s*[([][^)\]]*[)\]]/g, ' ').trim() || title.trim();
}

function splitSubtitle(title: string): { main: string; rest: string } {
  const plain = withoutBrackets(title);
  const cut = plain.search(/:|\s[-\u2013\u2014]\s/);
  return cut > 0 ? { main: plain.slice(0, cut), rest: plain.slice(cut) } : { main: plain, rest: '' };
}

function comparable(title: string): string {
  return normalizeTitleText(title).replace(/^(the|a|an) (?=.)/, '');
}

/** What to search for: the title without its subtitle or series, since Romance.io lists works. */
export function searchTitle(title: string): string {
  return splitSubtitle(title).main.trim();
}

/** 2 for the same title, 1 when only one side has a subtitle, 0 for different books. */
function titleAgreement(left: string, right: string): 0 | 1 | 2 {
  const whole = comparable(withoutBrackets(left));
  if (!whole) return 0;
  if (whole === comparable(withoutBrackets(right))) return 2;
  const a = splitSubtitle(left);
  const b = splitSubtitle(right);
  // Two different subtitles after one name are two books: "Dune: House Atreides", "Dune: The Machine Crusade".
  if (a.rest && b.rest) return 0;
  return comparable(a.main) !== '' && comparable(a.main) === comparable(b.main) ? 1 : 0;
}

function sameAuthor(left: string, right: string): boolean {
  const a = normalizeTitleText(foldTextForComparison(left));
  const b = normalizeTitleText(foldTextForComparison(right));
  if (!a || !b) return false;
  if (a.replaceAll(' ', '') === b.replaceAll(' ', '')) return true;
  const first = a.split(' ');
  const second = b.split(' ');
  if (first.length < 2 || second.length < 2 || first.at(-1) !== second.at(-1)) return false;
  // "R. Lee Smith" and "Robin Lee Smith", but not "Mary Smith" and "Mara Smith".
  return first[0] === second[0] || ((first[0].length === 1 || second[0].length === 1) && first[0][0] === second[0][0]);
}

/**
 * The record that is this book, or null. A wrong match would hide a book from people, so the title
 * has to be the same, not just close, and an author has to agree.
 */
export function pickRecord(book: BookToMatch, records: readonly RomanceIoRecord[]): RomanceIoRecord | null {
  let best: RomanceIoRecord | null = null;
  let bestAgreement = 0;
  for (const record of records) {
    const agreement = titleAgreement(book.title, record.title);
    if (agreement <= bestAgreement) continue;
    if (!book.authors.some((author) => record.authors.some((other) => sameAuthor(author, other)))) continue;
    best = record;
    bestAgreement = agreement;
  }
  return best;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

/** A record as the provider sends it, or null when it lacks what a match needs. */
export function readRecord(raw: unknown): RomanceIoRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const { providerId, title, authors, author, genres } = raw as Record<string, unknown>;
  if (typeof providerId !== 'string' || !providerId || providerId.length > 64 || typeof title !== 'string' || !title.trim()) return null;
  const names = strings(authors);
  const spice = strings(genres)
    .map(parseSpiceGenre)
    .find((entry) => entry !== null);
  return { id: providerId, title, authors: names.length > 0 ? names : strings([author]), spice: spice ?? null };
}

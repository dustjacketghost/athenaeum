import type { StoryGuideEntity, StoryGuidePayloadV1, StoryGuideTie } from '@bookorbit/types';

/** Characters the recap is told about, the most connected first. */
export const STORY_RECAP_MAX_CHARACTERS = 12;
/** A very long book's chapter summaries are shortened to fit this many characters in all. */
export const STORY_RECAP_MAX_INPUT_CHARS = 60_000;
export const STORY_RECAP_MAX_WORDS = 450;

export const STORY_RECAP_SYSTEM =
  'You write a "Previously on" recap of a novel for a reader who finished it a while ago and is about to start the next book in ' +
  'the series. They remember little, so remind them who matters and what happened, in plain, warm language.\n' +
  'Use only the chapter summaries and character notes you are given. Never add anything you know about the book, its author, its ' +
  'series or any adaptation, and never guess at what happens next.\n' +
  `Write at most ${STORY_RECAP_MAX_WORDS} words, as plain text with no headings and no Markdown:\n` +
  '1. Three or four short paragraphs telling the story in order, naming the main people and what they did.\n' +
  '2. Then a line reading exactly "Where things stand:" followed by three to six lines, each starting with "- ", on how the book ' +
  'leaves the main characters and any open threads.';

export interface StoryRecapSubject {
  title: string | null;
  seriesName: string | null;
  seriesIndex: string | null;
  guide: Pick<StoryGuidePayloadV1, 'sections' | 'entities' | 'ties' | 'summaries'>;
}

/** The characters with the most ties, then the most lines, in that order. */
export function mainCharacters(
  entities: readonly StoryGuideEntity[],
  ties: readonly StoryGuideTie[],
  limit = STORY_RECAP_MAX_CHARACTERS,
): StoryGuideEntity[] {
  const tieCounts = new Map<string, number>();
  for (const tie of ties) {
    tieCounts.set(tie.a, (tieCounts.get(tie.a) ?? 0) + tie.count);
    tieCounts.set(tie.b, (tieCounts.get(tie.b) ?? 0) + tie.count);
  }
  const weight = (entity: StoryGuideEntity) => (tieCounts.get(entity.key) ?? 0) * 2 + entity.lines.length + (entity.profiles?.length ?? 0);
  return entities
    .filter((entity) => entity.kind === 'character')
    .map((entity, order) => ({ entity, order, weight: weight(entity) }))
    .sort((a, b) => b.weight - a.weight || a.order - b.order)
    .slice(0, limit)
    .map(({ entity }) => entity);
}

/** What a character is by the end of the book: the last profile, or the last identity line. */
export function finalNote(entity: Pick<StoryGuideEntity, 'lines' | 'profiles'>): string | null {
  return entity.profiles?.at(-1)?.text ?? entity.lines.at(-1)?.text ?? null;
}

function sectionTitles(sections: StoryGuidePayloadV1['sections']): Map<number, string> {
  const titles = new Map<number, string>();
  for (const section of sections) if (section.title) titles.set(section.s, section.title);
  return titles;
}

/** The chapter summaries, each cut short evenly when all of them together are too long. */
export function chapterLines(guide: StoryRecapSubject['guide'], maxChars = STORY_RECAP_MAX_INPUT_CHARS): string[] {
  const titles = sectionTitles(guide.sections);
  const summaries = (guide.summaries ?? []).filter((line) => line.text.trim().length > 0);
  const total = summaries.reduce((sum, line) => sum + line.text.length, 0);
  const each = total > maxChars ? Math.max(80, Math.floor(maxChars / Math.max(1, summaries.length))) : Infinity;
  return summaries.map((line) => {
    const title = titles.get(line.through.s);
    const text = line.text.length > each ? `${line.text.slice(0, each).trimEnd()}...` : line.text;
    return title ? `${title}: ${text}` : text;
  });
}

export function storyRecapUser(subject: StoryRecapSubject): string {
  const heading = [
    subject.title ? `Book: ${subject.title}` : null,
    subject.seriesName ? `Series: ${subject.seriesName}${subject.seriesIndex ? `, book ${subject.seriesIndex}` : ''}` : null,
  ].filter((line): line is string => line !== null);
  const characters = mainCharacters(subject.guide.entities, subject.guide.ties)
    .map((entity) => {
      const note = finalNote(entity);
      return note ? `- ${entity.name}: ${note}` : `- ${entity.name}`;
    })
    .join('\n');
  return [
    ...heading,
    '',
    'Chapter summaries, in order:',
    chapterLines(subject.guide).join('\n'),
    '',
    'Main characters, as the book leaves them:',
    characters || '(none listed)',
  ].join('\n');
}

/** A guide with no chapter summaries has nothing to recap from. */
export function canRecap(guide: Pick<StoryGuidePayloadV1, 'summaries'>): boolean {
  return (guide.summaries ?? []).some((line) => line.text.trim().length > 0);
}

/** Trims the model's answer and drops any Markdown emphasis or headings it added anyway. */
export function cleanRecap(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) =>
      line
        .replace(/^#+\s*/, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/^\*\s+/, '- ')
        .trimEnd(),
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const STORY_SO_FAR_MAX_WORDS = 650;

export const STORY_SO_FAR_SYSTEM =
  'You write "The story so far" for a book series: one recap of all the earlier books, for a reader about to start the next ' +
  'book who remembers little of any of them. You are given a recap of each earlier book, in series order.\n' +
  'Use only those recaps. Never add anything you know about the books, their author, the series or any adaptation, and never ' +
  'guess at what happens next. Spell every name exactly as the recaps do.\n' +
  `Write at most ${STORY_SO_FAR_MAX_WORDS} words, as plain text with no headings and no Markdown:\n` +
  '1. The story in order, one short paragraph per book, each starting "In <book title>," and naming the main people and what ' +
  'they did. With more than five books, the oldest ones may share a paragraph. Give the latest book the most room.\n' +
  '2. Then a line reading exactly "Where things stand:" followed by three to six lines, each starting with "- ", on where the ' +
  'main characters and open threads stand at the end of the latest book, carrying over anything still open from earlier books.';

export interface StorySoFarBook {
  title: string | null;
  seriesIndex: string | null;
  recap: string | null;
}

export function storySoFarUser(seriesName: string, books: readonly StorySoFarBook[]): string {
  const parts = books.map((book) => {
    const label = `Book ${book.seriesIndex ?? '?'}: ${book.title ?? 'Untitled'}`;
    return book.recap ? `${label}\n${book.recap}` : `${label}\n(No recap of this book; mention only that it comes here.)`;
  });
  return [`Series: ${seriesName}`, '', ...parts.flatMap((part) => [part, ''])].join('\n').trim();
}

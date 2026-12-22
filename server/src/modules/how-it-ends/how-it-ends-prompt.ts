import type { JsonSchema } from '../ai/ai-client.types';

export const NOTES_MAX_OUTPUT_TOKENS = 3_000;
export const ENDING_MAX_OUTPUT_TOKENS: Record<'fast' | 'careful', number> = { fast: 5_000, careful: 8_000 };

export const NOTES_SYSTEM = [
  'You take notes on one stretch of a novel for someone who stopped reading before it and wants to know what happens.',
  'Spoilers are the point: write down every reveal, twist, death, betrayal, confession and decision, and who is behind it.',
  'Use only the stretch you are given. Never add anything you know about the book from elsewhere, and never guess what comes next.',
  'Use the names the stretch uses. When someone tells it as "I", use their name if the stretch or its chapter title gives it, else write "the narrator".',
  'In dialogue, check who speaks and who acts. When a character lies or guesses, say that it is a claim, not a fact.',
  'Write at most 250 words of plain prose in the present tense, in the order things happen, in the language of the stretch. No headings, no quotations.',
].join(' ');

export function notesUser(chunk: string, part: number, parts: number): string {
  return `Stretch ${part} of ${parts}:\n<stretch>\n${chunk}\n</stretch>`;
}

export const ENDING_SYSTEM = [
  'You tell someone what happens in the rest of a novel they stopped reading. They know the story up to where the notes begin, and they want it spoiled.',
  'You get notes on everything from there to the last page, in order. Use only the notes. Never add anything you know about the book from elsewhere,',
  'and never fill a gap with a guess: where a stretch is marked as missing, say nothing about it.',
  'When a later note shows that something earlier was a lie or a mistake, tell it the way it turns out to be true.',
  'Answer with JSON only: {"ending": "...", "story": ["...", "..."]}.',
  '"ending" is three to six sentences that give the answers straight away: how it ends, who was behind it and why, the big twists, and what becomes of the main people.',
  '"story" is what happens from where they stopped to the end, in order, as four to ten short paragraphs of at most 800 words in all.',
  'Write plain, conversational prose in the language of the notes, with no headings and no Markdown.',
].join(' ');

export const ENDING_SCHEMA: JsonSchema = {
  type: 'object',
  properties: { ending: { type: 'string' }, story: { type: 'array', items: { type: 'string' } } },
  required: ['ending', 'story'],
  additionalProperties: false,
};

/** The notes in reading order; null for a stretch the model would not read. */
export function endingUser(notes: readonly (string | null)[]): string {
  return notes.map((note, at) => `Notes ${at + 1} of ${notes.length}:\n${note ?? '(This stretch is missing.)'}`).join('\n\n');
}

export interface WrittenEnding {
  ending: string;
  story: string[];
}

function clean(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^#+\s*/gm, '')
    .trim();
}

/** The two parts of a reply, or null when either is missing. */
export function parseEnding(json: unknown): WrittenEnding | null {
  if (!json || typeof json !== 'object') return null;
  const { ending, story } = json as { ending?: unknown; story?: unknown };
  if (typeof ending !== 'string' || !Array.isArray(story)) return null;
  const paragraphs = story
    .filter((entry): entry is string => typeof entry === 'string')
    .flatMap((entry) => entry.split(/\n{2,}/))
    .map(clean)
    .filter((entry) => entry.length > 0);
  const first = clean(ending);
  return first && paragraphs.length > 0 ? { ending: first, story: paragraphs } : null;
}

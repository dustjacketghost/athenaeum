import type { StoryGuidePayloadV1 } from '@bookorbit/types'

export interface RecapParts {
  paragraphs: string[]
  /** The "Where things stand" lines, without their leading dash. */
  standing: string[]
}

const STANDING_HEADING = /^where things stand:?\s*$/i
const BULLET = /^[-*•]\s+/

/** Splits a written recap into its story paragraphs and the closing list of where things stand. */
export function recapParts(text: string): RecapParts {
  const paragraphs: string[] = []
  const standing: string[] = []
  let current: string[] = []
  let inStanding = false
  const flush = () => {
    if (current.length > 0) paragraphs.push(current.join(' '))
    current = []
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (STANDING_HEADING.test(line)) {
      flush()
      inStanding = true
      continue
    }
    if (BULLET.test(line)) {
      flush()
      standing.push(line.replace(BULLET, ''))
      continue
    }
    if (line.length === 0) {
      flush()
      continue
    }
    if (inStanding && standing.length > 0) {
      standing[standing.length - 1] += ` ${line}`
      continue
    }
    current.push(line)
  }
  flush()
  return { paragraphs, standing }
}

export interface ChapterSummary {
  /** The spine index the summary holds through, which is unique enough to key a list by. */
  key: string
  title: string | null
  text: string
}

/** The guide's chapter summaries in reading order, each with its chapter title when the book has one. */
export function chapterSummaries(guide: Pick<StoryGuidePayloadV1, 'sections' | 'summaries'>): ChapterSummary[] {
  const titles = new Map(guide.sections.map((section) => [section.s, section.title]))
  return (guide.summaries ?? [])
    .map((line, i) => ({ key: `${line.through.s}-${i}`, title: titles.get(line.through.s) ?? null, text: line.text.trim() }))
    .filter((line) => line.text.length > 0)
}

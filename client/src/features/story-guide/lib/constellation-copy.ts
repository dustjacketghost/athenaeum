import { i18n } from '@/i18n'
import type { Connection } from './constellations'

const t = i18n.global.t

const TIE_KEYS: Record<string, { out: string; in: string }> = {
  parent_of: { out: 'book.detail.story.constellations.ties.parent_of.out', in: 'book.detail.story.constellations.ties.parent_of.in' },
  grandparent_of: { out: 'book.detail.story.constellations.ties.grandparent_of.out', in: 'book.detail.story.constellations.ties.grandparent_of.in' },
  aunt_or_uncle_of: {
    out: 'book.detail.story.constellations.ties.aunt_or_uncle_of.out',
    in: 'book.detail.story.constellations.ties.aunt_or_uncle_of.in',
  },
  sibling_of: { out: 'book.detail.story.constellations.ties.sibling_of.out', in: 'book.detail.story.constellations.ties.sibling_of.in' },
  spouse_of: { out: 'book.detail.story.constellations.ties.spouse_of.out', in: 'book.detail.story.constellations.ties.spouse_of.in' },
  betrothed_to: { out: 'book.detail.story.constellations.ties.betrothed_to.out', in: 'book.detail.story.constellations.ties.betrothed_to.in' },
  cousin_of: { out: 'book.detail.story.constellations.ties.cousin_of.out', in: 'book.detail.story.constellations.ties.cousin_of.in' },
  relative_of: { out: 'book.detail.story.constellations.ties.relative_of.out', in: 'book.detail.story.constellations.ties.relative_of.in' },
  loves: { out: 'book.detail.story.constellations.ties.loves.out', in: 'book.detail.story.constellations.ties.loves.in' },
  bonded_to: { out: 'book.detail.story.constellations.ties.bonded_to.out', in: 'book.detail.story.constellations.ties.bonded_to.in' },
  friend_of: { out: 'book.detail.story.constellations.ties.friend_of.out', in: 'book.detail.story.constellations.ties.friend_of.in' },
  enemy_of: { out: 'book.detail.story.constellations.ties.enemy_of.out', in: 'book.detail.story.constellations.ties.enemy_of.in' },
  rival_of: { out: 'book.detail.story.constellations.ties.rival_of.out', in: 'book.detail.story.constellations.ties.rival_of.in' },
  teaches: { out: 'book.detail.story.constellations.ties.teaches.out', in: 'book.detail.story.constellations.ties.teaches.in' },
  works_for: { out: 'book.detail.story.constellations.ties.works_for.out', in: 'book.detail.story.constellations.ties.works_for.in' },
  studies_at: { out: 'book.detail.story.constellations.ties.studies_at.out', in: 'book.detail.story.constellations.ties.studies_at.in' },
  member_of: { out: 'book.detail.story.constellations.ties.member_of.out', in: 'book.detail.story.constellations.ties.member_of.in' },
  owns: { out: 'book.detail.story.constellations.ties.owns.out', in: 'book.detail.story.constellations.ties.owns.in' },
  lives_at: { out: 'book.detail.story.constellations.ties.lives_at.out', in: 'book.detail.story.constellations.ties.lives_at.in' },
}

/** A connection as read from the character's side: "Teaches Mara", "Taught by Ilse". */
export function connectionText(connection: Pick<Connection, 'type' | 'outgoing' | 'symmetric' | 'label' | 'otherName'>): string {
  const keys = TIE_KEYS[connection.type]
  const side = connection.outgoing || connection.symmetric ? 'out' : 'in'
  if (keys) return t(keys[side], { name: connection.otherName })
  const label = connection.label.charAt(0).toUpperCase() + connection.label.slice(1)
  return side === 'out'
    ? t('book.detail.story.constellations.ties.other.out', { label, name: connection.otherName })
    : t('book.detail.story.constellations.ties.other.in', { label: connection.label, name: connection.otherName })
}

/** A section's name in the chapter picker: its own title, else "Part 3". */
export function chapterLabel(option: { title: string | null; number: number }): string {
  return option.title ?? t('book.detail.story.constellations.part', { number: option.number })
}

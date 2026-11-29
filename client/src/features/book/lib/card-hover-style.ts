import { ref } from 'vue'
import type { CardHoverStyle } from '@bookorbit/types'

/**
 * The signed-in reader's card hover style, kept in step with their settings by `syncCardHoverStyle`. It
 * lives here, apart from auth, so book cards can read it without pulling in the router.
 */
export const currentCardHoverStyle = ref<CardHoverStyle>('dock')

export function toCardHoverStyle(value: unknown): CardHoverStyle {
  return value === 'classic' ? 'classic' : 'dock'
}

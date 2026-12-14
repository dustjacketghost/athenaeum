import { ref, watch } from 'vue'
import { storage } from '@/services/storage'

/** How a badge shows its age group. */
export type AgeGroupBadgeMode = 'text' | 'both' | 'icon'
/** The badge on covers can also be turned off. */
export type AgeGroupCoverMode = 'off' | AgeGroupBadgeMode

export const AGE_GROUP_BADGE_MODES: readonly AgeGroupBadgeMode[] = ['text', 'both', 'icon']
export const AGE_GROUP_COVER_MODES: readonly AgeGroupCoverMode[] = ['off', 'text', 'both', 'icon']

function normalize<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback
}

const badgeMode = ref<AgeGroupBadgeMode>(normalize(storage.get('ageGroupBadgeMode', 'both'), AGE_GROUP_BADGE_MODES, 'both'))
const coverMode = ref<AgeGroupCoverMode>(normalize(storage.get('ageGroupCoverMode', 'icon'), AGE_GROUP_COVER_MODES, 'icon'))
const genreMode = ref<AgeGroupBadgeMode>(normalize(storage.get('genrePillMode', 'both'), AGE_GROUP_BADGE_MODES, 'both'))

watch(badgeMode, (value) => storage.set('ageGroupBadgeMode', value))
watch(coverMode, (value) => storage.set('ageGroupCoverMode', value))
watch(genreMode, (value) => storage.set('genrePillMode', value))

/** Fork. This browser's choices for the age group badge on the book page and on covers, and for genre pills. */
export function useAgeGroupDisplay() {
  return { badgeMode, coverMode, genreMode }
}

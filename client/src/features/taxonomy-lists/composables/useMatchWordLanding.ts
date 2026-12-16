import { computed, ref } from 'vue'
import { matchAllowedGenre } from '@bookorbit/types'
import { useGenrePolicy } from '@/features/book/composables/useGenrePolicy'
import { useAgeGroups } from '@/features/age-groups/composables/useAgeGroups'
import { useTaxonomyQuickDecide } from './useTaxonomyQuickDecide'
import { wordKey, type WordLanding, type WordTarget, type WordTargetKind } from '../lib/match-word-picks'

/**
 * Fork. Where the approved lists send each word a metadata result offers, for the compare view's
 * genre and tag rows. People who can edit the lists see translations and can decide new words on
 * the spot; everyone else sees only whether a word is on the lists.
 */
export function useMatchWordLanding() {
  // The quick-decide boxes are not this view's: a decision only changes the lists here.
  const quick = useTaxonomyQuickDecide(ref<string[]>([]), ref<string[]>([]))
  const { policy, load: loadPolicy } = useGenrePolicy()
  const ageGroups = useAgeGroups()

  const listsOn = computed(() => policy.value.fromLists === true)
  const canDecide = computed(() => quick.active.value)
  const known = computed(() => new Map(quick.targets.value.map((target) => [wordKey(target.name), target])))
  const ageNames = computed(() => ageGroups.ageGroups.value.map((group) => group.name))

  // Until the lists load, every word would look approved as offered.
  const ready = ref(false)

  async function load(): Promise<void> {
    try {
      await Promise.all([loadPolicy().then(() => quick.load()), ageGroups.ensureLoaded()])
    } finally {
      ready.value = true
    }
  }

  function target(name: string, fallback: WordTargetKind): WordTarget {
    return known.value.get(wordKey(name)) ?? { name, kind: fallback }
  }

  function fromDecider(word: string, rowKind: WordTargetKind): WordLanding {
    const status = quick.status(word)
    if (status.state === 'listed') return { state: 'listed', targets: [target(word, rowKind)] }
    if (status.state === 'unknown') return { state: 'unknown' }
    const { action, targets } = status.translation
    if (action === 'drop') return { state: 'drop' }
    const named = targets.map((name) => target(name, rowKind))
    return action === 'pick' ? { state: 'pick', choices: named } : { state: 'listed', targets: named }
  }

  function fromPolicy(word: string): WordLanding {
    const genre = matchAllowedGenre(word, policy.value.genres)
    if (genre) return { state: 'listed', targets: [{ name: genre, kind: 'genre' }] }
    const tag = matchAllowedGenre(word, policy.value.tags ?? [])
    if (tag) return { state: 'listed', targets: [{ name: tag, kind: 'tag' }] }
    const age = matchAllowedGenre(word, ageNames.value)
    if (age) return { state: 'listed', targets: [{ name: age, kind: 'age' }] }
    return { state: 'unknown' }
  }

  function classify(word: string, rowKind: WordTargetKind): WordLanding {
    if (canDecide.value) return fromDecider(word, rowKind)
    if (listsOn.value) return fromPolicy(word)
    return { state: 'listed', targets: [{ name: word, kind: rowKind }] }
  }

  return { quick, listsOn, canDecide, ready, load, classify }
}

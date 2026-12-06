import type { CoverAspectRatio } from '@bookorbit/types'
import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'
import { useDisplaySettings } from '@/composables/useDisplaySettings'
import { coverStyleShape } from '../lib/cover-style'

/** Fork. A grid's tile shape once the reader's cover style is applied: the style's shape wins over the view's own. */
export function useStyledGridAspectRatio(ratio: MaybeRefOrGetter<CoverAspectRatio>): ComputedRef<CoverAspectRatio> {
  const { coverStyle } = useDisplaySettings()
  return computed(() => coverStyleShape(coverStyle.value) ?? toValue(ratio))
}

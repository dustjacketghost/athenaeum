import { ref, watch } from 'vue'
import type { TaxonomyPickerStyle } from '@bookorbit/types'
import { storage } from '@/services/storage'

export const PICKER_STYLES: readonly TaxonomyPickerStyle[] = ['panel', 'drawer']
const KEY = 'taxonomyPickerStyle'

function normalize(value: unknown): TaxonomyPickerStyle {
  return PICKER_STYLES.includes(value as TaxonomyPickerStyle) ? (value as TaxonomyPickerStyle) : 'panel'
}

const style = ref<TaxonomyPickerStyle>(normalize(storage.get(KEY, 'panel')))
watch(style, (value) => storage.set(KEY, value))

/** Fork. This browser's choice of genre and tag picker in the book editors: the pop-out panel or the side drawer. */
export function usePickerStyle() {
  function toggle() {
    style.value = style.value === 'panel' ? 'drawer' : 'panel'
  }
  return { style, toggle }
}

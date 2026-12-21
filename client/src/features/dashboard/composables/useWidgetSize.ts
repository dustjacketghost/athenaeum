import { computed, inject, provide, type InjectionKey, type Ref } from 'vue'
import type { DashboardCardSize } from '@bookorbit/types'

import { DEFAULT_CARD_SIZE } from '../lib/widget-sizes'

const SIZE: InjectionKey<Ref<DashboardCardSize>> = Symbol('dashboard card size')

/** Fork: tells the card below this component which of its sizes to draw. */
export function provideWidgetSize(size: Ref<DashboardCardSize>): void {
  provide(SIZE, size)
}

/**
 * Fork: the size this card is drawn at. `isSized` is false on a phone, where cards are swiped one
 * at a time and keep the upstream height.
 */
export function useWidgetSize() {
  const given = inject(SIZE, null)
  const size = computed(() => given?.value ?? DEFAULT_CARD_SIZE)
  const isLine = computed(() => size.value === 'slim' || size.value === 'strip')
  return { size, isLine, isSized: given !== null }
}

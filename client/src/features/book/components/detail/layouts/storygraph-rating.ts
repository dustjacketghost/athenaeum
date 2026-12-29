import { inject, provide, reactive, type InjectionKey, type Ref, type UnwrapNestedRefs } from 'vue'
import { useStorygraphBookRating } from '@/features/storygraph/composables/useStorygraphBookRating'

type LayoutStorygraphRating = UnwrapNestedRefs<ReturnType<typeof useStorygraphBookRating>>

const LAYOUT_STORYGRAPH_RATING_KEY: InjectionKey<LayoutStorygraphRating> = Symbol('layoutStorygraphRating')

/** Fork. Loaded once per page: the Reviews badge links to the matched book and the more menu checks or fixes it. */
export function provideLayoutStorygraphRating(bookId: Ref<number>, onChanged: () => void): void {
  provide(LAYOUT_STORYGRAPH_RATING_KEY, reactive(useStorygraphBookRating(bookId, onChanged)))
}

export function useLayoutStorygraphRating(): LayoutStorygraphRating {
  const rating = inject(LAYOUT_STORYGRAPH_RATING_KEY)
  if (!rating) throw new Error('useLayoutStorygraphRating needs BookDetailsAltLayout')
  return rating
}

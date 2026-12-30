import type { ComputedRef, InjectionKey } from 'vue'

/** The day a group of covers is shown under, when that is not each book's first release day. */
export const SHELF_DAY_KEY: InjectionKey<ComputedRef<string>> = Symbol('discover-shelf-day')

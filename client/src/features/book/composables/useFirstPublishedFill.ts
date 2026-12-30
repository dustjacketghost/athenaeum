import { computed, ref } from 'vue'

interface PublishedYears {
  publishedYear: number | null
  originalPublishedYear: number | null
}

/**
 * Fork: a blank First published takes the year of the published date, and keeps up with it until the
 * editor is saved and opened again, or a person or a metadata source gives it a year of its own.
 */
export function useFirstPublishedFill(form: PublishedYears, isHeld: () => boolean) {
  const following = ref(false)
  /** The year showing was filled in here, not saved, typed or taken from a source. */
  const filled = computed(() => following.value && form.originalPublishedYear !== null)

  function start() {
    following.value = form.originalPublishedYear === null
  }

  /** `known` is the first year the date's own source gives, which beats the date's. */
  function follow(known?: number) {
    if (!following.value || isHeld()) return
    form.originalPublishedYear = known ?? fillableYear(form.publishedYear)
    if (known !== undefined) release()
  }

  function release() {
    following.value = false
  }

  return { filled, start, follow, release }
}

/** Null for a year still being typed, so "202" never shows up as the first year. */
function fillableYear(year: number | null): number | null {
  return year !== null && Number.isInteger(year) && year >= 1000 && year <= 2200 ? year : null
}

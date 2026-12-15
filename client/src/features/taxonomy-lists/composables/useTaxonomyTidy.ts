import { ref } from 'vue'
import type { TaxonomyTidyPage } from '@bookorbit/types'
import { api } from '@/lib/api'

export interface TaxonomyTidyTotals {
  totalBooks: number
  scanned: number
  booksChanged: number
  ageGroupsFilled: number
  booksLocked: number
  waitingWords: number
}

const EMPTY: TaxonomyTidyTotals = { totalBooks: 0, scanned: 0, booksChanged: 0, ageGroupsFilled: 0, booksLocked: 0, waitingWords: 0 }

/**
 * Fork. Runs "Tidy my library" a page at a time, so a large library never needs one long request,
 * and a stopped run can simply be started again: tidied books come back unchanged.
 */
export function useTaxonomyTidy() {
  const running = ref<'check' | 'apply' | null>(null)
  const totals = ref<TaxonomyTidyTotals | null>(null)
  const checked = ref(false)
  const failed = ref<string | null>(null)
  let listRevision = 0

  async function page(afterId: number, apply: boolean): Promise<TaxonomyTidyPage | string | null> {
    try {
      const res = await api('/api/v1/taxonomy-lists/tidy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ afterId, apply }),
      })
      if (res.ok) return (await res.json()) as TaxonomyTidyPage
      const body = (await res.json().catch(() => null)) as { message?: unknown } | null
      return typeof body?.message === 'string' ? body.message : null
    } catch {
      return null
    }
  }

  async function run(apply: boolean): Promise<boolean> {
    if (running.value) return false
    running.value = apply ? 'apply' : 'check'
    failed.value = null
    checked.value = false
    const startedRevision = listRevision
    const sum = { ...EMPTY }
    const words = new Set<string>()
    totals.value = { ...sum }
    try {
      let afterId = 0
      for (;;) {
        const result = await page(afterId, apply)
        if (result === null || typeof result === 'string') {
          failed.value = result ?? ''
          return false
        }
        sum.totalBooks = result.totalBooks
        sum.scanned += result.scanned
        sum.booksChanged += result.booksChanged
        sum.ageGroupsFilled += result.ageGroupsFilled
        sum.booksLocked += result.booksLocked
        for (const word of result.waitingWords) words.add(word.toLowerCase())
        sum.waitingWords = words.size
        totals.value = { ...sum }
        if (result.done) break
        afterId = result.lastId
      }
      checked.value = !apply && startedRevision === listRevision
      if (!apply && !checked.value) totals.value = null
      return true
    } finally {
      running.value = null
    }
  }

  /** The lists changed, so the last check no longer says what Tidy would do. */
  function forgetCheck(): void {
    listRevision += 1
    if (running.value || !checked.value) return
    checked.value = false
    totals.value = null
  }

  return { running, totals, checked, failed, check: () => run(false), apply: () => run(true), forgetCheck }
}

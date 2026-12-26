import { ref } from 'vue'
import type { BookDockStatistics } from '@bookorbit/types'
import { api } from '@/lib/api'
import type { BookDockKey } from './useBookDockFiles'

export function useBookDockStatistics() {
  const statistics = ref<BookDockStatistics | null>(null)
  let requestSeq = 0
  let loadedDock: BookDockKey | null = null

  async function fetchStatistics(dock: BookDockKey = 'all') {
    const request = ++requestSeq
    try {
      const res = await api(dock === 'all' ? '/api/v1/book-dock/statistics' : `/api/v1/book-dock/statistics?dock=${dock}`)
      if (!res.ok) throw new Error(`Statistics request failed: ${res.status}`)
      const data = (await res.json()) as BookDockStatistics
      if (request !== requestSeq) return
      statistics.value = data
      loadedDock = dock
    } catch {
      // Counts of the same dock stay on a failed refresh; another dock's would be wrong here.
      if (request === requestSeq && loadedDock !== dock) statistics.value = null
    }
  }

  return { statistics, fetchStatistics }
}

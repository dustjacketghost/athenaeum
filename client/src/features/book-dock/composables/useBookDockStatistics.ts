import { ref } from 'vue'
import type { BookDockStatistics } from '@bookorbit/types'
import { api } from '@/lib/api'
import type { BookDockKey } from './useBookDockFiles'

export function useBookDockStatistics() {
  const statistics = ref<BookDockStatistics | null>(null)
  let requestSeq = 0

  async function fetchStatistics(dock: BookDockKey = 'all') {
    const request = ++requestSeq
    try {
      const res = await api(dock === 'all' ? '/api/v1/book-dock/statistics' : `/api/v1/book-dock/statistics?dock=${dock}`)
      if (!res.ok) return
      const data = (await res.json()) as BookDockStatistics
      if (request === requestSeq) statistics.value = data
    } catch {
      if (request === requestSeq) statistics.value = null
    }
  }

  return { statistics, fetchStatistics }
}

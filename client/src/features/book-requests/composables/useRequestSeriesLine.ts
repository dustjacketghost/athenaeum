import { ref } from 'vue'

const STORAGE_KEY = 'bookorbit.requests.seriesLine'

function readStored(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'hidden'
  } catch {
    return true
  }
}

const shown = ref(readStored())

/** Fork: whether each request names its series under the title. On until someone turns it off. */
export function useRequestSeriesLine() {
  function setShown(next: boolean): void {
    shown.value = next
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'shown' : 'hidden')
    } catch {
      // A preference that cannot be persisted still applies for this session.
    }
  }

  return { shown, setShown }
}

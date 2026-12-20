import { shallowRef } from 'vue'
import type { BookSelectionPayload } from '@bookorbit/types'

export interface SceneSkipBulkRequest {
  selection: BookSelectionPayload
  /** Books selected, for the dialog's wording before the estimate arrives. */
  count: number
}

const request = shallowRef<SceneSkipBulkRequest | null>(null)

/** Fork: the app-wide Scan for scenes dialog, asked for from the selection bar. */
export function useSceneSkipBulkRequest() {
  function openSceneSkipBulk(next: SceneSkipBulkRequest) {
    request.value = next
  }

  function closeSceneSkipBulk() {
    request.value = null
  }

  return { request, openSceneSkipBulk, closeSceneSkipBulk }
}

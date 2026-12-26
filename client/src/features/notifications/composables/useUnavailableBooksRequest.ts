import { shallowRef } from 'vue'
import type { UnavailableBookRef } from '@bookorbit/types'

const request = shallowRef<UnavailableBookRef[] | null>(null)

/** Fork: the app-wide list of books that went missing, asked for from a notification or its toast. */
export function useUnavailableBooksRequest() {
  function openUnavailableBooks(books: UnavailableBookRef[]) {
    request.value = books
  }

  function closeUnavailableBooks() {
    request.value = null
  }

  return { request, openUnavailableBooks, closeUnavailableBooks }
}

import { NotificationType, type NotificationItem, type UnavailableBookRef } from '@bookorbit/types'

/** Fork: the books a "Book unavailable" notification names. Empty for one stored before it named them. */
export function unavailableBookRefs(notification: Pick<NotificationItem, 'type' | 'meta'>): UnavailableBookRef[] {
  if (notification.type !== NotificationType.BooksUnavailable) return []
  const books = notification.meta?.books
  if (!Array.isArray(books)) return []
  return books.filter(
    (book): book is UnavailableBookRef =>
      typeof book === 'object' &&
      book !== null &&
      Number.isInteger((book as UnavailableBookRef).id) &&
      typeof (book as UnavailableBookRef).title === 'string',
  )
}

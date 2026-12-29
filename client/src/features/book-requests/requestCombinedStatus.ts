import { BOOK_REQUEST_SHOWN_TRACKING_STATUSES } from '@bookorbit/types'
import type { BookRequestStatus, BookRequestShownTrackingStatus } from '@bookorbit/types'

/**
 * Fork: the request list has one Status column. While a request is only waiting, it shows the
 * tracking status in place of "Approved", which says nothing a waiting request does not. A failure
 * reads the same way while automatic downloads are off, since nothing was going to fetch it anyway.
 */
export function statusShowsTracking(status: BookRequestStatus, automaticDownloads: boolean): boolean {
  return status === 'approved' || (status === 'failed' && !automaticDownloads)
}

/** Fork: a Status filter choice that is a tracking status rather than a workflow status. */
export const TRACKING_FILTER_PREFIX = 'tracking:'

export type CombinedStatusFilterValue = BookRequestStatus | `${typeof TRACKING_FILTER_PREFIX}${BookRequestShownTrackingStatus}` | ''

/**
 * Fork: the choices of the one Status filter, tracking statuses first. "Approved" never shows in
 * the column, so it is not offered, and neither is "Failed" while automatic downloads are off.
 */
export function combinedStatusFilterOptions(
  viewStatuses: readonly BookRequestStatus[],
  automaticDownloads: boolean,
): { value: CombinedStatusFilterValue; tracking: BookRequestShownTrackingStatus | null; status: BookRequestStatus | null }[] {
  const tracking = BOOK_REQUEST_SHOWN_TRACKING_STATUSES.map((value) => ({
    value: `${TRACKING_FILTER_PREFIX}${value}` as const,
    tracking: value,
    status: null,
  }))
  const statuses = viewStatuses
    .filter((status) => status !== 'approved' && (automaticDownloads || status !== 'failed'))
    .map((status) => ({ value: status, tracking: null, status }))
  return [...tracking, ...statuses]
}

/** Fork: the filter value for what the list is filtered on now. */
export function combinedStatusFilterValue(status: BookRequestStatus | '', tracking: string): CombinedStatusFilterValue {
  if (tracking && (BOOK_REQUEST_SHOWN_TRACKING_STATUSES as readonly string[]).includes(tracking)) {
    return `${TRACKING_FILTER_PREFIX}${tracking as BookRequestShownTrackingStatus}`
  }
  return status
}

/** Fork: the list filters a Status choice sets. A tracking choice clears the workflow status, and the other way round. */
export function combinedStatusFilterPatch(value: string): { status: BookRequestStatus | ''; tracking: BookRequestShownTrackingStatus | '' } {
  if (value.startsWith(TRACKING_FILTER_PREFIX)) {
    const tracking = value.slice(TRACKING_FILTER_PREFIX.length)
    if ((BOOK_REQUEST_SHOWN_TRACKING_STATUSES as readonly string[]).includes(tracking)) {
      return { status: '', tracking: tracking as BookRequestShownTrackingStatus }
    }
    return { status: '', tracking: '' }
  }
  return { status: value as BookRequestStatus | '', tracking: '' }
}

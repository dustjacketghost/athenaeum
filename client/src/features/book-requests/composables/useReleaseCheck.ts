import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { BookRequestItem } from '@bookorbit/types'
import { formatDate } from '@/i18n/formatters'
import { releaseCheckLine, releaseCheckOutcome } from '../releaseCheck'

/** From YYYY-MM-DD, read as a calendar day rather than a moment, so no time zone can shift it. */
function formatDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  return formatDate(new Date(year!, month! - 1, date!), { dateStyle: 'medium' })
}

/** Fork: what each site said the last time a request's release date was looked up, one line each. */
export function useReleaseCheckLines(request: () => BookRequestItem | null) {
  const { t } = useI18n()
  const lines = computed(() =>
    (request()?.releaseCheck?.sites ?? []).map((site) => ({
      provider: site.provider,
      result: site.result,
      text: releaseCheckLine(t, site, formatDay),
    })),
  )
  return { lines }
}

/** Fork: says how a check somebody just asked for went. */
export function useReleaseCheckToast() {
  const { t } = useI18n()
  return function showReleaseCheckResult(request: BookRequestItem) {
    const outcome = releaseCheckOutcome(request)
    if (outcome === 'found' && request.publishedDate) {
      toast.success(t('bookRequests.releaseCheck.toastFound', { date: formatDay(request.publishedDate) }))
      return
    }
    if (outcome === 'none') {
      toast.info(t('bookRequests.releaseCheck.toastNone'))
      return
    }
    const sites = (request.releaseCheck?.sites ?? []).filter((site) => site.result === 'failed')
    const description = sites.map((site) => releaseCheckLine(t, site, formatDay)).join(' · ')
    if (sites.length > 0) toast.warning(t('bookRequests.releaseCheck.toastFailed'), { description })
    else toast.warning(t('bookRequests.releaseCheck.toastNoSites'))
  }
}

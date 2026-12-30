import { reactive, readonly, shallowRef, watch } from 'vue'
import { toast } from 'vue-sonner'
import type { BookRequestItem, DiscoverSuggestion, NewReleaseRequestFormat } from '@bookorbit/types'
import { requestNewRelease } from '@/features/new-releases/api/new-releases'
import { useSeriesBooks } from '@/features/new-releases/composables/useSeriesBooks'
import { i18n } from '@/i18n'
import { ApiError, errorMessage } from '@/lib/api-json'
import { toWork } from '@/features/discover/lib/works'
import { cancelRequests, recordRequests, requestSuggestion } from '../api/discover-hub'
import { releaseOf } from '../lib/release-suggestion'

const UNDO_MS = 8000

/** Shared by the button on a cover and the one on the card, so either shows a request already on its way. */
const sending = reactive(new Set<string>())
/** The book whose card should open on the request form, because one click was not enough. */
const choosing = shallowRef<{ workKey: string; formats?: NewReleaseRequestFormat[] } | null>(null)
const changed = shallowRef<{ workKey: string; requested: boolean } | null>(null)

/** Runs whenever a book was requested from Discover, or its request was taken back. */
export function onDiscoverRequestChange(run: (workKey: string, requested: boolean) => void) {
  watch(changed, (change) => {
    if (change) run(change.workKey, change.requested)
  })
}

export type DiscoverRequestOutcome = 'requested' | 'choose' | 'failed'

/** Fork: asks for a book in one step, in the server's default formats unless told which. */
export function useDiscoverRequest() {
  // The global translator: Undo may be pressed after the page that made the request is gone.
  const t = i18n.global.t
  const { offerSeries } = useSeriesBooks()

  function announce(workKey: string, requested: boolean) {
    changed.value = { workKey, requested }
  }

  /** The formats a request now exists for and their ids, or null when the reader has to choose something first. */
  async function file(item: DiscoverSuggestion, formats?: NewReleaseRequestFormat[]) {
    const release = releaseOf(item)
    if (!release) {
      const result = await requestSuggestion({
        work: toWork(item),
        ...(formats ? { formats } : {}),
        ...(/^\d{4}-\d{2}-\d{2}$/.test(item.releaseDate ?? '') ? { releaseDate: item.releaseDate } : {}),
      })
      return result.outcome === 'requested' ? result : null
    }
    try {
      const { requested, requestIds = [] } = await requestNewRelease(release.id, formats)
      return { requested, requestIds }
    } catch (error) {
      if (error instanceof ApiError && [400, 403, 409].includes(error.status)) return null
      throw error
    }
  }

  async function undo(workKey: string, title: string, requestIds: number[]) {
    try {
      const { failed } = await cancelRequests(requestIds)
      if (failed.length) toast.error(t('discoverHub.requested.cancelFailed'))
      else toast.success(t('discoverHub.requested.cancelled', { title }))
    } catch (error) {
      toast.error(errorMessage(error, 'discoverHub.requested.cancelFailed'))
    } finally {
      announce(workKey, false)
    }
  }

  function offerRestOfSeries(item: DiscoverSuggestion) {
    if (!item.seriesName) return
    const release = releaseOf(item)
    const index = Number.parseFloat(item.seriesIndex ?? '')
    const audible = item.links.find((link) => link.source === 'audible')?.id
    void offerSeries(
      {
        name: item.seriesName,
        author: item.authors[0] ?? null,
        title: item.title,
        seriesIndex: Number.isFinite(index) ? index : null,
        hardcoverIds: release?.providerIds.hardcover ? [release.providerIds.hardcover] : [],
        audibleAsins: audible ? [audible] : [],
      },
      // Coming soon lists the later books itself, so only earlier ones are worth asking about.
      { onlyEarlier: release !== null },
    )
  }

  async function request(item: DiscoverSuggestion, formats?: NewReleaseRequestFormat[]): Promise<DiscoverRequestOutcome> {
    const { workKey, title } = item
    if (sending.has(workKey)) return 'failed'
    sending.add(workKey)
    try {
      const filed = await file(item, formats)
      if (!filed) {
        choosing.value = { workKey, formats }
        return 'choose'
      }
      const { requested, requestIds } = filed
      toast.success(t('newReleases.request.done', { title, count: requested.length }), {
        duration: UNDO_MS,
        ...(requestIds.length ? { action: { label: t('common.undo'), onClick: () => void undo(workKey, title, requestIds) } } : {}),
      })
      announce(workKey, true)
      offerRestOfSeries(item)
      return 'requested'
    } catch (error) {
      toast.error(errorMessage(error, 'newReleases.errors.request'))
      return 'failed'
    } finally {
      sending.delete(workKey)
    }
  }

  /** Requests the form on a card filed by itself: listed with the others, and told to the page. */
  async function recordSent(item: DiscoverSuggestion, made: readonly BookRequestItem[]) {
    try {
      if (made.length) await recordRequests(made.map(({ id }) => id))
    } catch {
      // The request stands; it is only missing from the short list in Discover's settings.
    }
    announce(item.workKey, made.length > 0)
  }

  /** Given once, for the book whose card should open on the form, with the formats the reader had picked. */
  function takeChoice(workKey: string): { formats?: NewReleaseRequestFormat[] } | null {
    const choice = choosing.value
    if (choice?.workKey !== workKey) return null
    choosing.value = null
    return choice
  }

  return { sending: readonly(sending), choosing: readonly(choosing), request, recordSent, takeChoice }
}

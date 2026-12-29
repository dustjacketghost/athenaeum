import type {
  CreateReleaseFollowPayload,
  FollowAllResult,
  NewReleaseDetails,
  NewReleaseRequestFormat,
  NewReleaseRequestResult,
  NewReleasesOverview,
  NewReleasesServerSettings,
  NewReleasesUserSettings,
  UpdateNewReleasesUserSettingsPayload,
  ReleaseFollow,
  ReleaseFollowKind,
  ReleaseFollowPage,
  SeriesBooksRequestPayload,
  SeriesBooksRequestResult,
  SeriesBooksResult,
  SeriesSiteIds,
} from '@bookorbit/types'

import { apiJson, apiSend, jsonBody } from '@/lib/api-json'

const BASE = '/api/v1/new-releases'

export function getNewReleases(): Promise<NewReleasesOverview> {
  return apiJson(BASE, undefined, 'newReleases.errors.load')
}

/** Fork: the summary, narrators and length of one listed book, looked up when its card opens. */
export function getNewReleaseDetails(id: number): Promise<NewReleaseDetails> {
  return apiJson(`${BASE}/${id}/details`, undefined, 'newReleases.errors.load')
}

export function listReleaseFollows(query: {
  kind?: ReleaseFollowKind
  search?: string
  offset?: number
  limit?: number
}): Promise<ReleaseFollowPage> {
  const params = new URLSearchParams()
  if (query.kind) params.set('kind', query.kind)
  if (query.search) params.set('search', query.search)
  if (query.offset) params.set('offset', String(query.offset))
  if (query.limit) params.set('limit', String(query.limit))
  const suffix = params.toString()
  return apiJson(`${BASE}/follows${suffix ? `?${suffix}` : ''}`, undefined, 'newReleases.errors.loadFollows')
}

export async function findReleaseFollow(kind: ReleaseFollowKind, name: string): Promise<ReleaseFollow | null> {
  const params = new URLSearchParams({ kind, name })
  const body = await apiJson<{ follow: ReleaseFollow | null }>(
    `${BASE}/follows/find?${params.toString()}`,
    undefined,
    'newReleases.errors.loadFollows',
  )
  return body.follow
}

export function followForReleases(input: CreateReleaseFollowPayload): Promise<ReleaseFollow> {
  return apiJson(`${BASE}/follows`, jsonBody('POST', input), 'newReleases.errors.follow')
}

/** Fork: whether the new books of one followed series are requested for the user. */
export function setFollowAutoRequest(id: number, autoRequest: boolean): Promise<ReleaseFollow> {
  return apiJson(`${BASE}/follows/${id}`, jsonBody('PUT', { autoRequest }), 'newReleases.autoRequest.failed')
}

/** Fork: names the user unfollowed are skipped and listed back, unless `includeUnfollowed`. */
export function followAllForReleases(kind: ReleaseFollowKind, includeUnfollowed = false): Promise<FollowAllResult> {
  return apiJson(`${BASE}/follows/all`, jsonBody('POST', includeUnfollowed ? { kind, includeUnfollowed } : { kind }), 'newReleases.errors.followAll')
}

export function unfollowForReleases(id: number): Promise<void> {
  return apiSend(`${BASE}/follows/${id}`, { method: 'DELETE' }, 'newReleases.errors.unfollow')
}

export function setNewReleaseHidden(id: number, hidden: boolean): Promise<void> {
  return apiSend(`${BASE}/${id}/state`, jsonBody('PUT', { state: hidden ? 'dismissed' : null }), 'newReleases.errors.hide')
}

export function saveNewReleasesSettings(settings: UpdateNewReleasesUserSettingsPayload): Promise<NewReleasesUserSettings> {
  return apiJson(`${BASE}/settings`, jsonBody('PUT', settings), 'newReleases.errors.saveSettings')
}

/** Without `formats`, the server's default ones are requested. */
export function requestNewRelease(id: number, formats?: NewReleaseRequestFormat[]): Promise<NewReleaseRequestResult> {
  return apiJson(`${BASE}/${id}/request`, jsonBody('POST', formats ? { formats } : {}), 'newReleases.errors.request')
}

export function getNewReleasesServerSettings(): Promise<NewReleasesServerSettings> {
  return apiJson(`${BASE}/server-settings`, undefined, 'newReleases.errors.loadServerSettings')
}

export function saveNewReleasesServerSettings(settings: NewReleasesServerSettings): Promise<NewReleasesServerSettings> {
  return apiJson(`${BASE}/server-settings`, jsonBody('PUT', settings), 'newReleases.errors.saveSettings')
}

/** A series to look up, with ids of a book of it when they are known. */
export interface SeriesLookup extends Partial<SeriesSiteIds> {
  name: string
  author?: string | null
}

/** Fork: every book of a series and where each stands for this user. */
export function getSeriesBooks(series: SeriesLookup): Promise<SeriesBooksResult> {
  const params = new URLSearchParams({ name: series.name })
  if (series.author) params.set('author', series.author)
  if (series.hardcoverIds?.length) params.set('hardcoverIds', series.hardcoverIds.join(','))
  if (series.audibleAsins?.length) params.set('audibleAsins', series.audibleAsins.join(','))
  return apiJson(`${BASE}/series-books?${params.toString()}`, undefined, 'newReleases.seriesBooks.loadFailed')
}

export function requestSeriesBooks(series: SeriesLookup, keys: string[]): Promise<SeriesBooksRequestResult> {
  const payload: SeriesBooksRequestPayload = {
    name: series.name,
    ...(series.author ? { author: series.author } : {}),
    ...(series.hardcoverIds?.length ? { hardcoverIds: series.hardcoverIds } : {}),
    ...(series.audibleAsins?.length ? { audibleAsins: series.audibleAsins } : {}),
    keys,
  }
  return apiJson(`${BASE}/series-books/request`, jsonBody('POST', payload), 'newReleases.seriesBooks.requestFailed')
}

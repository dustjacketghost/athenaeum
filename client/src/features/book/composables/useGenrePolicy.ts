import { computed, ref } from 'vue'
import { matchAllowedGenre, normalizeAllowedGenres, type GenrePolicy, type UpdateGenrePolicyPayload } from '@bookorbit/types'
import { api } from '@/lib/api'

const ENDPOINT = '/api/v1/genre-policy'

const policy = ref<GenrePolicy>({ enabled: false, genres: [] })
/** True once a policy has been read or saved, so a settings form never edits an empty stand-in. */
const loaded = ref(false)
/** Saves still on their way, shared so a settings form opened again mid-save stays locked until it lands. */
const pendingSaves = ref(0)
let inFlight: Promise<void> | null = null
let latestLoad = 0

function cleanList(value: unknown): string[] {
  return Array.isArray(value) ? normalizeAllowedGenres(value.filter((entry): entry is string => typeof entry === 'string')) : []
}

function cleanGroups(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out: Record<string, string> = Object.create(null)
  for (const [tag, group] of Object.entries(value)) if (typeof group === 'string' && group.trim()) out[tag] = group
  return out
}

function normalize(value: unknown): GenrePolicy {
  const raw = (value ?? {}) as Partial<GenrePolicy>
  const policy: GenrePolicy = { enabled: raw.enabled === true, genres: cleanList(raw.genres) }
  if (raw.fromLists === true) {
    policy.fromLists = true
    policy.tags = cleanList(raw.tags)
    policy.tagGroups = cleanGroups(raw.tagGroups)
  }
  return policy
}

/**
 * The server's allowed-genre list, shared by every editor on the page. Reloaded on each `load` so a
 * change made in settings reaches an editor opened afterwards.
 */
export function useGenrePolicy() {
  const restricted = computed(() => policy.value.enabled)
  /** Fork: tags are limited only while the approved genre and tag lists are on. */
  const tagsRestricted = computed(() => policy.value.fromLists === true)
  const saving = computed(() => pendingSaves.value > 0)

  async function fetchPolicy(started: number): Promise<void> {
    try {
      const res = await api(ENDPOINT)
      if (!res.ok) return
      const next = normalize(await res.json())
      if (started !== latestLoad) return
      policy.value = next
      loaded.value = true
    } catch {
      // Unknown leaves editors unrestricted; the server still drops genres outside the list.
    }
  }

  /**
   * `fresh` starts a new request after a settings change, so an older one still in flight cannot answer for it.
   * The settings form stays locked until that request succeeds, because the policy may have just changed shape.
   */
  function load(options: { fresh?: boolean } = {}): Promise<void> {
    if (inFlight && !options.fresh) return inFlight
    if (options.fresh) loaded.value = false
    const request = fetchPolicy(++latestLoad).finally(() => {
      if (inFlight === request) inFlight = null
    })
    inFlight = request
    return request
  }

  async function save(payload: UpdateGenrePolicyPayload): Promise<boolean> {
    const loadsWhenSent = latestLoad
    pendingSaves.value += 1
    try {
      const res = await api(ENDPOINT, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) return false
      const saved = normalize(await res.json())
      // A read started during the save may have answered from before it, so read again now that the save is in.
      if (latestLoad !== loadsWhenSent) {
        await load({ fresh: true })
        return true
      }
      latestLoad += 1
      policy.value = saved
      loaded.value = true
      return true
    } catch {
      return false
    } finally {
      pendingSaves.value -= 1
    }
  }

  /** The allowed spelling of a typed genre, or null while restricted and it is not on the list. */
  function acceptGenre(raw: string): string | null {
    const trimmed = raw.trim()
    if (!trimmed) return null
    return restricted.value ? matchAllowedGenre(trimmed, policy.value.genres) : trimmed
  }

  /** Allowed genres containing the query, for a picker that may only offer those. */
  async function searchAllowed(query: string): Promise<string[]> {
    const needle = query.trim().toLowerCase()
    return policy.value.genres.filter((genre) => !needle || genre.toLowerCase().includes(needle)).slice(0, 20)
  }

  /** The list spelling of a typed tag, or null while the tag list is on and it is not on it. */
  function acceptTag(raw: string): string | null {
    const trimmed = raw.trim()
    if (!trimmed) return null
    return tagsRestricted.value ? matchAllowedGenre(trimmed, policy.value.tags ?? []) : trimmed
  }

  /** Approved tags containing the query, for a picker that may only offer those. */
  async function searchAllowedTags(query: string): Promise<string[]> {
    const needle = query.trim().toLowerCase()
    return (policy.value.tags ?? []).filter((tag) => !needle || tag.toLowerCase().includes(needle)).slice(0, 20)
  }

  return { policy, loaded, saving, restricted, tagsRestricted, load, save, acceptGenre, searchAllowed, acceptTag, searchAllowedTags }
}

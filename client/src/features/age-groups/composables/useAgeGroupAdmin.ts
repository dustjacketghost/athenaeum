import { ref } from 'vue'
import type { AgeGroup, AgeGroupFromGenresPreview, AgeGroupFromGenresResult, CreateAgeGroupRequest, UpdateAgeGroupRequest } from '@bookorbit/types'
import { api } from '@/lib/api'
import { useAgeGroups } from './useAgeGroups'

const JSON_HEADERS = { 'Content-Type': 'application/json' }

/** Fork. Changing the age group list, for the settings page. Every change refreshes the shared list. */
export function useAgeGroupAdmin() {
  const { setGroups } = useAgeGroups()
  const rows = ref<AgeGroup[]>([])
  const loading = ref(false)
  const loadFailed = ref(false)
  /** Bumped by every load and change, so a slower, older list never replaces a newer one. */
  let generation = 0

  async function load(): Promise<void> {
    const started = ++generation
    loading.value = true
    loadFailed.value = false
    try {
      const res = await api('/api/v1/age-groups?counts=true')
      if (started !== generation) return
      if (!res.ok) {
        loadFailed.value = true
        return
      }
      const next = (await res.json()) as AgeGroup[]
      if (started !== generation) return
      apply(next)
    } catch {
      loadFailed.value = true
    } finally {
      loading.value = false
    }
  }

  function applyChange(next: AgeGroup[]) {
    generation += 1
    apply(next)
  }

  function apply(next: AgeGroup[]) {
    rows.value = next.slice().sort((a, b) => a.position - b.position || a.id - b.id)
    setGroups(rows.value)
  }

  async function create(body: CreateAgeGroupRequest): Promise<boolean> {
    const res = await api('/api/v1/age-groups', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) }).catch(() => null)
    if (!res?.ok) return false
    const created = (await res.json().catch(() => null)) as AgeGroup | null
    if (created) applyChange([...rows.value.filter((row) => row.id !== created.id), { ...created, bookCount: 0 }])
    await load()
    return true
  }

  async function update(id: number, body: UpdateAgeGroupRequest): Promise<boolean> {
    const res = await api(`/api/v1/age-groups/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(body) }).catch(() => null)
    if (!res?.ok) return false
    const saved = (await res.json()) as AgeGroup
    applyChange(rows.value.map((row) => (row.id === id ? { ...row, ...saved, bookCount: row.bookCount } : row)))
    return true
  }

  /** `in-use` when a person's age group limit hides it: their limit has to change first. */
  async function remove(id: number): Promise<'deleted' | 'in-use' | 'failed'> {
    const res = await api(`/api/v1/age-groups/${id}`, { method: 'DELETE' }).catch(() => null)
    if (res?.status === 409) return 'in-use'
    if (!res?.ok) return 'failed'
    applyChange(rows.value.filter((row) => row.id !== id))
    return 'deleted'
  }

  async function move(id: number, step: -1 | 1): Promise<boolean> {
    const ids = rows.value.map((row) => row.id)
    const at = ids.indexOf(id)
    const to = at + step
    if (at < 0 || to < 0 || to >= ids.length) return true
    ids.splice(to, 0, ...ids.splice(at, 1))
    const res = await api('/api/v1/age-groups/order', { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify({ ids }) }).catch(() => null)
    if (!res?.ok) return false
    applyChange((await res.json()) as AgeGroup[])
    return true
  }

  async function previewFromGenres(): Promise<AgeGroupFromGenresPreview | null> {
    const res = await api('/api/v1/age-groups/from-genres').catch(() => null)
    return res?.ok ? ((await res.json()) as AgeGroupFromGenresPreview) : null
  }

  async function moveFromGenres(removeGenres: boolean): Promise<AgeGroupFromGenresResult | null> {
    const res = await api('/api/v1/age-groups/from-genres', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ removeGenres }),
    }).catch(() => null)
    if (!res?.ok) return null
    const result = (await res.json()) as AgeGroupFromGenresResult
    await load()
    return result
  }

  return { rows, loading, loadFailed, load, create, update, remove, move, previewFromGenres, moveFromGenres }
}

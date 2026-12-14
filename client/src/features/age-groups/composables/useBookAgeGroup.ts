import { computed, ref, watch, type Ref } from 'vue'
import { api } from '@/lib/api'

/** Fork. A book's age group being edited: what is saved, the pick not yet saved, and saving it. */
export function useBookAgeGroup(book: Ref<{ id: number; ageGroupId?: number | null }>) {
  const saved = ref<number | null>(book.value.ageGroupId ?? null)
  const draft = ref<number | null>(saved.value)
  const saving = ref(false)

  watch(
    () => [book.value.id, book.value.ageGroupId ?? null] as const,
    ([, ageGroupId], previous) => {
      const sameBook = previous?.[0] === book.value.id
      const untouched = draft.value === saved.value
      saved.value = ageGroupId
      if (!sameBook || untouched) draft.value = ageGroupId
    },
  )

  const dirty = computed(() => draft.value !== saved.value)

  async function save(): Promise<boolean> {
    if (!dirty.value) return true
    saving.value = true
    try {
      const res = await api(`/api/v1/books/${book.value.id}/age-group`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ageGroupId: draft.value }),
      })
      if (!res.ok) return false
      saved.value = draft.value
      return true
    } catch {
      return false
    } finally {
      saving.value = false
    }
  }

  function reset() {
    draft.value = saved.value
  }

  return { saved, draft, saving, dirty, save, reset }
}

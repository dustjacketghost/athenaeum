import { computed, ref, watch, type Ref } from 'vue'
import { AI_ALLOWANCE_MAX_DOLLARS, type UpdateUserAiAllowanceRequest, type UserAiAllowance } from '@bookorbit/types'
import { api } from '@/lib/api'

/** Fork: one person's monthly AI limit, loaded and saved on its own, apart from the user form. */
export function useUserAiAllowance(userId: Ref<number | undefined>) {
  const allowance = ref<UserAiAllowance | null>(null)
  const draft = ref('')
  const loading = ref(false)
  const saving = ref(false)
  const loadFailed = ref(false)
  const saveFailed = ref(false)

  function toDraft(value: UserAiAllowance | null): string {
    return value?.monthlyLimit == null ? '' : String(value.monthlyLimit)
  }

  const parsed = computed<number | null | undefined>(() => {
    const text = draft.value.trim()
    if (text === '') return null
    if (!/^(\d+(\.\d{1,2})?|\.\d{1,2})$/.test(text)) return undefined
    const value = Number(text)
    return value <= AI_ALLOWANCE_MAX_DOLLARS ? value : undefined
  })
  const invalid = computed(() => parsed.value === undefined)
  const dirty = computed(() => !invalid.value && parsed.value !== (allowance.value?.monthlyLimit ?? null))

  watch(
    userId,
    async (id, _, onCleanup) => {
      let current = true
      onCleanup(() => {
        current = false
      })
      allowance.value = null
      draft.value = ''
      loadFailed.value = false
      if (!id) return
      loading.value = true
      try {
        const res = await api(`/api/v1/users/${id}/ai-allowance`)
        if (!res.ok) throw new Error()
        const body = (await res.json()) as UserAiAllowance
        if (!current) return
        allowance.value = body
        draft.value = toDraft(body)
      } catch {
        if (current) loadFailed.value = true
      } finally {
        if (current) loading.value = false
      }
    },
    { immediate: true },
  )

  async function save(): Promise<boolean> {
    const id = userId.value
    if (!id || invalid.value) return false
    saving.value = true
    saveFailed.value = false
    try {
      const body: UpdateUserAiAllowanceRequest = { monthlyLimit: parsed.value ?? null }
      const res = await api(`/api/v1/users/${id}/ai-allowance`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error()
      allowance.value = (await res.json()) as UserAiAllowance
      draft.value = toDraft(allowance.value)
      return true
    } catch {
      saveFailed.value = true
      return false
    } finally {
      saving.value = false
    }
  }

  return { allowance, draft, loading, saving, loadFailed, saveFailed, invalid, dirty, save }
}

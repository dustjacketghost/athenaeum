import { computed, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { EXPLICIT_LIST_MAX_IDS, type ExplicitListMatch } from '@bookorbit/types'

import { checkExplicitList, markBooksExplicit } from '../../api/explicit-list'
import { chunkIds, isDefaultGroup, parseBookIds, parseExplicitCsv, type ExplicitListGroup } from '../utils/explicit-list'

/** Large enough for a CSV of every book in a big library, small enough to read in the browser. */
const MAX_FILE_BYTES = 20 * 1024 * 1024

export type ExplicitListStep = 'choose' | 'checking' | 'review' | 'marking' | 'done'

/**
 * Fork: marks the books of a list explicit. The list is a CSV (for example the explicit content review,
 * whose groups can be chosen) or ids pasted in. Each book is checked first, then marked as if ticked by
 * hand; long lists go in parts, so the progress shows and a second run carries on where one stopped.
 */
export function useExplicitList() {
  const { t } = useI18n()

  const fileName = ref<string | null>(null)
  const fileIds = shallowRef<number[] | null>(null)
  const groups = shallowRef<ExplicitListGroup[]>([])
  const selectedGroups = ref<Set<string>>(new Set())
  const pasted = ref('')
  const error = ref<string | null>(null)

  const step = ref<ExplicitListStep>('choose')
  const found = shallowRef<ExplicitListMatch[]>([])
  const missing = ref(0)
  const processed = ref(0)
  const total = ref(0)
  const changed = ref(0)

  const pastedIds = computed(() => parseBookIds(pasted.value))
  const chosenIds = computed<number[]>(() => {
    if (groups.value.length > 0) {
      const ids: number[] = []
      for (const group of groups.value) {
        if (!selectedGroups.value.has(group.key)) continue
        for (const id of group.bookIds) ids.push(id)
      }
      return ids
    }
    return fileIds.value ?? pastedIds.value
  })
  const toMark = computed(() => found.value.filter((book) => !book.explicit))
  const alreadyExplicit = computed(() => found.value.length - toMark.value.length)
  const progressPercent = computed(() => (total.value > 0 ? Math.min(100, Math.round((processed.value / total.value) * 100)) : 0))
  const reading = ref(false)
  const busy = computed(() => reading.value || step.value === 'checking' || step.value === 'marking')

  function clearResults() {
    found.value = []
    missing.value = 0
    processed.value = 0
    total.value = 0
    changed.value = 0
    step.value = 'choose'
  }

  function clearFile() {
    fileName.value = null
    fileIds.value = null
    groups.value = []
    selectedGroups.value = new Set()
    error.value = null
    clearResults()
  }

  async function loadFile(file: File) {
    clearFile()
    if (file.size > MAX_FILE_BYTES) {
      error.value = t('tools.explicitList.errors.tooLarge')
      return
    }
    reading.value = true
    let text: string
    try {
      text = await file.text()
    } catch {
      error.value = t('tools.explicitList.errors.read')
      return
    } finally {
      reading.value = false
    }
    const parsed = parseExplicitCsv(text)
    if (parsed.kind === 'error') {
      error.value = t(parsed.reason === 'noIdColumn' ? 'tools.explicitList.errors.noIdColumn' : 'tools.explicitList.errors.empty')
      return
    }
    fileName.value = file.name
    pasted.value = ''
    if (parsed.kind === 'ids') {
      fileIds.value = parsed.bookIds
      return
    }
    groups.value = parsed.groups
    selectedGroups.value = new Set(parsed.groups.filter(isDefaultGroup).map((group) => group.key))
  }

  function setPasted(text: string) {
    if (fileName.value !== null) clearFile()
    pasted.value = text
    clearResults()
  }

  function toggleGroup(key: string) {
    const next = new Set(selectedGroups.value)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    selectedGroups.value = next
    clearResults()
  }

  async function check() {
    const ids = chosenIds.value
    if (ids.length === 0 || busy.value) return
    clearResults()
    error.value = null
    step.value = 'checking'
    total.value = ids.length
    const matches: ExplicitListMatch[] = []
    let notFound = 0
    try {
      for (const part of chunkIds(ids, EXPLICIT_LIST_MAX_IDS)) {
        const result = await checkExplicitList(part)
        matches.push(...result.found)
        notFound += result.missing.length
        processed.value += part.length
      }
      found.value = matches
      missing.value = notFound
      step.value = 'review'
    } catch (err) {
      error.value = err instanceof Error ? err.message : t('tools.explicitList.errors.check')
      step.value = 'choose'
    }
  }

  async function mark() {
    const ids = toMark.value.map((book) => book.bookId)
    if (ids.length === 0 || busy.value) return
    error.value = null
    step.value = 'marking'
    processed.value = 0
    total.value = ids.length
    changed.value = 0
    const marked = new Set<number>()
    try {
      for (const part of chunkIds(ids, EXPLICIT_LIST_MAX_IDS)) {
        const result = await markBooksExplicit(part)
        changed.value += result.changed
        for (const id of part) marked.add(id)
        processed.value += part.length
      }
      step.value = 'done'
    } catch (err) {
      error.value = err instanceof Error ? err.message : t('tools.explicitList.errors.mark')
      step.value = 'review'
    } finally {
      if (marked.size > 0) found.value = found.value.map((book) => (marked.has(book.bookId) ? { ...book, explicit: true } : book))
    }
  }

  return {
    fileName,
    groups,
    selectedGroups,
    pasted,
    error,
    step,
    found,
    missing,
    processed,
    total,
    changed,
    chosenIds,
    toMark,
    alreadyExplicit,
    progressPercent,
    busy,
    loadFile,
    clearFile,
    setPasted,
    toggleGroup,
    check,
    mark,
  }
}

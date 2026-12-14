<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { toast } from 'vue-sonner'
import type { AgeGroup, AgeGroupFromGenresPreview } from '@bookorbit/types'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { formatNumber } from '@/i18n/formatters'
import { usePermissions } from '@/features/auth/composables/usePermissions'
import AgeGroupRow from './components/AgeGroupRow.vue'
import { useAgeGroupAdmin } from './composables/useAgeGroupAdmin'

const { t } = useI18n()
const { isSuperuser } = usePermissions()
const admin = useAgeGroupAdmin()
const { rows, loadFailed } = admin

const busy = ref(false)
const newName = ref('')
const newAges = ref('')
const deleting = ref<AgeGroup | null>(null)

const preview = ref<AgeGroupFromGenresPreview | null>(null)
const removeGenres = ref(true)
const moving = ref(false)
const confirmMove = ref(false)
const assignable = computed(() => preview.value?.groups.reduce((sum, group) => sum + group.books, 0) ?? 0)
const movable = computed(() => Math.max(assignable.value, removeGenres.value ? (preview.value?.genreCleanup ?? 0) : 0))

const previewFailed = ref(false)
let previewGeneration = 0

async function refreshPreview() {
  if (!isSuperuser.value) return
  const started = ++previewGeneration
  preview.value = null
  previewFailed.value = false
  const next = await admin.previewFromGenres()
  if (started !== previewGeneration) return
  preview.value = next
  previewFailed.value = next === null
}

function handlePreviewRetry() {
  void refreshPreview()
}

onMounted(async () => {
  await admin.load()
  await refreshPreview()
})

async function run(work: () => Promise<boolean>, failKey: string) {
  busy.value = true
  try {
    if (!(await work())) toast.error(t(failKey))
  } finally {
    busy.value = false
  }
}

async function handleSave(group: AgeGroup, changes: { name: string; ages: string | null; icon: string | null }) {
  let saved = false
  await run(async () => {
    saved = await admin.update(group.id, changes)
    return saved
  }, 'ageGroups.settings.saveFailed')
  if (saved) await refreshPreview()
}

function handleMove(group: AgeGroup, step: -1 | 1) {
  void run(() => admin.move(group.id, step), 'ageGroups.settings.saveFailed')
}

function askDelete(group: AgeGroup) {
  deleting.value = group
}

function cancelDelete() {
  deleting.value = null
}

async function confirmDelete() {
  const group = deleting.value
  if (!group) return
  busy.value = true
  try {
    const outcome = await admin.remove(group.id)
    if (outcome === 'in-use') toast.error(t('ageGroups.settings.deleteInUse'))
    else if (outcome === 'failed') toast.error(t('ageGroups.settings.deleteFailed'))
    else await refreshPreview()
  } finally {
    busy.value = false
    deleting.value = null
  }
}

async function handleAdd() {
  const name = newName.value.trim()
  if (!name) return
  await run(async () => {
    const ok = await admin.create({ name, ages: newAges.value.trim() || null })
    if (ok) {
      newName.value = ''
      newAges.value = ''
    }
    return ok
  }, 'ageGroups.settings.addFailed')
  await refreshPreview()
}

function handleRetry() {
  void admin.load()
}

function askMove() {
  confirmMove.value = true
}

function cancelMove() {
  confirmMove.value = false
}

async function handleMoveFromGenres() {
  moving.value = true
  try {
    const result = await admin.moveFromGenres(removeGenres.value)
    if (!result) {
      toast.error(t('ageGroups.move.failed'))
      return
    }
    toast.success(t('ageGroups.move.done', { count: result.assigned, shown: formatNumber(result.assigned) }))
    await refreshPreview()
  } finally {
    moving.value = false
    confirmMove.value = false
  }
}
</script>

<template>
  <div class="space-y-6">
    <section class="space-y-2">
      <div>
        <h2 class="settings-label">{{ t('ageGroups.settings.title') }}</h2>
        <p class="settings-hint">{{ t('ageGroups.settings.hint') }}</p>
      </div>
      <p v-if="loadFailed" class="flex items-center gap-2 text-sm text-destructive">
        {{ t('ageGroups.settings.loadFailed') }}
        <button type="button" class="font-semibold underline" @click="handleRetry">{{ t('ageGroups.settings.retry') }}</button>
      </p>
      <div class="divide-y divide-border overflow-hidden rounded-lg border border-border">
        <AgeGroupRow
          v-for="(group, index) in rows"
          :key="group.id"
          :group="group"
          :first="index === 0"
          :last="index === rows.length - 1"
          :busy="busy"
          @save="handleSave(group, $event)"
          @move="handleMove(group, $event)"
          @remove="askDelete(group)"
        />
        <form class="grid gap-2 bg-card px-4 py-3 md:grid-cols-[1fr_1fr_auto] md:px-5" @submit.prevent="handleAdd">
          <input
            v-model="newName"
            maxlength="64"
            class="h-8 rounded-md border border-input bg-background px-2 text-sm"
            :placeholder="t('ageGroups.settings.newName')"
          />
          <input
            v-model="newAges"
            maxlength="120"
            class="h-8 rounded-md border border-input bg-background px-2 text-sm"
            :placeholder="t('ageGroups.settings.agesPlaceholder')"
          />
          <button type="submit" class="rounded-md border border-border px-3 text-xs font-semibold" :disabled="busy || !newName.trim()">
            {{ t('ageGroups.settings.add') }}
          </button>
        </form>
      </div>
      <p class="settings-hint">{{ t('ageGroups.settings.colourHint') }}</p>
    </section>

    <p v-if="isSuperuser && previewFailed" class="flex items-center gap-2 text-sm text-destructive" data-testid="age-group-move-failed">
      {{ t('ageGroups.move.loadFailed') }}
      <button type="button" class="font-semibold underline" @click="handlePreviewRetry">{{ t('ageGroups.settings.retry') }}</button>
    </p>
    <section v-if="isSuperuser && preview" class="space-y-3 rounded-lg border border-border bg-card px-4 py-4 md:px-5" data-testid="age-group-move">
      <div>
        <h2 class="settings-label">{{ t('ageGroups.move.title') }}</h2>
        <p class="settings-hint">{{ t('ageGroups.move.hint') }}</p>
      </div>
      <ul class="space-y-1 text-sm">
        <li v-for="group in preview.groups" :key="group.ageGroupId" class="flex justify-between gap-4">
          <span>{{ group.name }}</span>
          <span class="tabular-nums text-muted-foreground">{{
            t('ageGroups.settings.books', { count: group.books, shown: formatNumber(group.books) })
          }}</span>
        </li>
      </ul>
      <p v-if="preview.conflicts > 0" class="text-xs text-muted-foreground">
        {{ t('ageGroups.move.conflicts', { count: preview.conflicts, shown: formatNumber(preview.conflicts) }) }}
      </p>
      <p v-if="preview.alreadySet > 0" class="text-xs text-muted-foreground">
        {{ t('ageGroups.move.alreadySet', { count: preview.alreadySet, shown: formatNumber(preview.alreadySet) }) }}
      </p>
      <p v-if="removeGenres && preview.genreCleanup > 0" class="text-xs text-muted-foreground">
        {{ t('ageGroups.move.genreCleanup', { count: preview.genreCleanup, shown: formatNumber(preview.genreCleanup) }) }}
      </p>
      <p v-if="preview.keptGenres.length > 0" class="text-xs text-muted-foreground" data-testid="age-group-kept-genres">
        {{ t('ageGroups.move.keptGenres', { names: preview.keptGenres.join(', ') }) }}
      </p>
      <label class="flex items-center gap-2 text-sm">
        <input v-model="removeGenres" type="checkbox" class="size-4 rounded-xs border-input accent-primary" />
        {{ t('ageGroups.move.removeGenres') }}
      </label>
      <button
        type="button"
        class="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
        :disabled="moving || movable === 0"
        data-testid="age-group-move-button"
        @click="askMove"
      >
        {{ t('ageGroups.move.button', { count: movable, shown: formatNumber(movable) }) }}
      </button>
    </section>

    <ConfirmDialog
      :open="deleting !== null"
      :title="t('ageGroups.settings.deleteTitle', { name: deleting?.name ?? '' })"
      :description="t('ageGroups.settings.deleteBody', { count: deleting?.bookCount ?? 0, shown: formatNumber(deleting?.bookCount ?? 0) })"
      :confirm-label="t('ageGroups.settings.delete')"
      :busy="busy"
      @confirm="confirmDelete"
      @cancel="cancelDelete"
    />
    <ConfirmDialog
      :open="confirmMove"
      :title="t('ageGroups.move.confirmTitle')"
      :description="
        removeGenres
          ? t('ageGroups.move.confirmBodyRemove', { count: movable, shown: formatNumber(movable) })
          : t('ageGroups.move.confirmBodyKeep', { count: movable, shown: formatNumber(movable) })
      "
      :confirm-label="t('ageGroups.move.confirm')"
      :destructive="false"
      :busy="moving"
      @confirm="handleMoveFromGenres"
      @cancel="cancelMove"
    />
  </div>
</template>

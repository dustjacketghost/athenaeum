<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookText, Pencil } from '@lucide/vue'
import { toast } from 'vue-sonner'
import ToggleSwitch from '@/components/ui/ToggleSwitch.vue'
import TitleOrderSetting from '@/features/settings/components/TitleOrderSetting.vue'
import { useDisplaySettings, type BookDetailsButtonAction } from '@/composables/useDisplaySettings'
import { useSeriesCollapsePreference } from '@/features/book/composables/useSeriesCollapsePreference'
import { useBookRequestVisibility } from '@/features/book-requests/composables/useBookRequestVisibility'
import RatingScaleSetting from './components/RatingScaleSetting.vue'
import { useCawpileSetting } from '@/features/book/composables/useCawpileSetting'

const { t } = useI18n()

const { bookCardPrimaryAction, smartScopeFilterExpanded, bookDetailsButtonAction, openHighlightsInPeek, showBackupFiles } = useDisplaySettings()
const { prefs, setPreference } = useSeriesCollapsePreference()
const { showBookRequests, saving: savingBookRequestVisibility, setShowBookRequests } = useBookRequestVisibility()
const { enabled: cawpileEnabled, saving: savingCawpile, setEnabled: setCawpileEnabled } = useCawpileSetting()

const globalCollapseEnabled = computed(() => prefs.value?.global ?? false)

const detailsButtonOptions = computed<{ id: BookDetailsButtonAction; label: string; hint: string; icon: typeof BookText }[]>(() => [
  {
    id: 'details',
    label: t('settings.appearance.behavior.detailsButton.details'),
    hint: t('settings.appearance.behavior.detailsButton.detailsHint'),
    icon: BookText,
  },
  {
    id: 'edit-metadata',
    label: t('settings.appearance.behavior.detailsButton.editMetadata'),
    hint: t('settings.appearance.behavior.detailsButton.editMetadataHint'),
    icon: Pencil,
  },
])

function setBookDetailsButtonAction(action: BookDetailsButtonAction) {
  bookDetailsButtonAction.value = action
}

async function handleGlobalCollapseToggle(value: boolean) {
  await setPreference('global', value)
}

async function handleBookRequestVisibilityToggle(value: boolean) {
  if (!(await setShowBookRequests(value))) toast.error(t('settings.appearance.behavior.bookRequests.updateFailed'))
}

async function handleCawpileToggle(value: boolean) {
  if (!(await setCawpileEnabled(value))) toast.error(t('settings.appearance.behavior.ratings.cawpile.saveFailed'))
}
</script>

<template>
  <div>
    <p class="settings-group-label">
      {{ t('settings.appearance.behavior.title') }}
    </p>
    <div class="settings-card">
      <div class="flex flex-col gap-3 px-4 py-3.5 md:flex-row md:items-center md:justify-between md:px-5 md:py-4 bg-card">
        <div class="min-w-0">
          <p class="settings-label">
            {{ t('settings.appearance.behavior.detailsButton.label') }}
          </p>
          <p class="settings-hint md:whitespace-normal">
            {{ t('settings.appearance.behavior.detailsButton.hint') }}
          </p>
        </div>
        <div
          class="grid w-full gap-1 rounded-lg border border-border bg-muted/50 p-1 sm:w-auto sm:grid-cols-2"
          data-testid="details-button-action-control"
        >
          <button
            v-for="opt in detailsButtonOptions"
            :key="opt.id"
            class="flex min-w-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-left text-xs font-medium transition-colors"
            :class="bookDetailsButtonAction === opt.id ? 'bg-background shadow-xs text-foreground' : 'text-muted-foreground hover:text-foreground'"
            :aria-pressed="bookDetailsButtonAction === opt.id"
            @click="setBookDetailsButtonAction(opt.id)"
          >
            <component :is="opt.icon" class="size-3.5 shrink-0" />
            <span class="min-w-0">
              <span class="block truncate">{{ opt.label }}</span>
              <span class="block truncate text-[10px] font-normal opacity-75">{{ opt.hint }}</span>
            </span>
          </button>
        </div>
      </div>
      <RatingScaleSetting />
      <div class="settings-row">
        <div class="min-w-0">
          <label for="book-card-primary-action" class="settings-label">
            {{ t('settings.appearance.behavior.bookCardPrimaryAction.label') }}
          </label>
          <p id="book-card-primary-action-hint" class="settings-hint">
            {{ t('settings.appearance.behavior.bookCardPrimaryAction.hint') }}
          </p>
        </div>
        <select
          id="book-card-primary-action"
          v-model="bookCardPrimaryAction"
          aria-describedby="book-card-primary-action-hint"
          class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring md:w-40"
        >
          <option value="read">{{ t('book.actions.read') }}</option>
          <option value="peek">{{ t('book.actions.peek') }}</option>
        </select>
      </div>
      <div class="flex items-center justify-between gap-3 px-4 py-3 md:px-5 md:py-3.5 bg-card">
        <div class="min-w-0">
          <p class="settings-label">
            {{ t('settings.appearance.behavior.filterPreview.label') }}
          </p>
          <p class="settings-hint overflow-hidden text-ellipsis whitespace-nowrap md:whitespace-normal md:overflow-visible">
            {{ t('settings.appearance.behavior.filterPreview.hint') }}
          </p>
        </div>
        <ToggleSwitch v-model="smartScopeFilterExpanded" />
      </div>
      <div class="flex items-center justify-between gap-3 px-4 py-3 md:px-5 md:py-3.5 bg-card">
        <div class="min-w-0">
          <p class="settings-label">
            {{ t('settings.appearance.behavior.highlightPeek.label') }}
          </p>
          <p class="settings-hint overflow-hidden text-ellipsis whitespace-nowrap md:whitespace-normal md:overflow-visible">
            {{ t('settings.appearance.behavior.highlightPeek.hint') }}
          </p>
        </div>
        <ToggleSwitch v-model="openHighlightsInPeek" :aria-label="t('settings.appearance.behavior.highlightPeek.label')" />
      </div>
      <div class="flex items-center justify-between gap-3 px-4 py-3 md:px-5 md:py-3.5 bg-card">
        <div class="min-w-0">
          <p class="settings-label">{{ t('settings.appearance.behavior.backupFiles.label') }}</p>
          <p class="settings-hint">{{ t('settings.appearance.behavior.backupFiles.hint') }}</p>
        </div>
        <ToggleSwitch v-model="showBackupFiles" :aria-label="t('settings.appearance.behavior.backupFiles.label')" />
      </div>
      <div class="flex items-center justify-between gap-3 px-4 py-3 md:px-5 md:py-3.5 bg-card">
        <div class="min-w-0">
          <p class="settings-label">
            {{ t('settings.appearance.behavior.collapseSeries.label') }}
          </p>
          <p class="settings-hint overflow-hidden text-ellipsis whitespace-nowrap md:whitespace-normal md:overflow-visible">
            Group books in the same series into a single card in library, collection, and Smart Scope views
          </p>
        </div>
        <ToggleSwitch :model-value="globalCollapseEnabled" @update:model-value="handleGlobalCollapseToggle" />
      </div>
      <div class="flex items-center justify-between gap-3 px-4 py-3 md:px-5 md:py-3.5 bg-card">
        <div class="min-w-0">
          <p class="settings-label">{{ t('settings.appearance.behavior.bookRequests.showLabel') }}</p>
          <p class="settings-hint">{{ t('settings.appearance.behavior.bookRequests.hint') }}</p>
        </div>
        <ToggleSwitch
          :model-value="showBookRequests"
          :disabled="savingBookRequestVisibility"
          :aria-label="t('settings.appearance.behavior.bookRequests.showLabel')"
          @update:model-value="handleBookRequestVisibilityToggle"
        />
      </div>
    </div>

    <p class="settings-group-label mt-5">{{ t('settings.appearance.behavior.ratings.title') }}</p>
    <div class="settings-card">
      <div class="flex items-center justify-between gap-3 px-4 py-3 md:px-5 md:py-3.5 bg-card">
        <div class="min-w-0">
          <p class="settings-label">{{ t('settings.appearance.behavior.ratings.cawpile.label') }}</p>
          <p class="settings-hint">{{ t('settings.appearance.behavior.ratings.cawpile.hint') }}</p>
        </div>
        <ToggleSwitch
          :model-value="cawpileEnabled"
          :disabled="savingCawpile"
          :aria-label="t('settings.appearance.behavior.ratings.cawpile.label')"
          @update:model-value="handleCawpileToggle"
        />
      </div>
    </div>

    <TitleOrderSetting />
  </div>
</template>

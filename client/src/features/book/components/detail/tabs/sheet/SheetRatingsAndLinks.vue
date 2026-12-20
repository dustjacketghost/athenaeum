<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Star, X } from '@lucide/vue'
import { IDENTIFIER_INPUT_KIND_BY_FIELD } from '@bookorbit/types'
import IdentifierInput from '@/components/ui/IdentifierInput.vue'
import SheetRow from './SheetRow.vue'
import { useEditMetadataSheet } from './edit-metadata-sheet'
import { QUIET_ID } from './sheet-styles'

/** Fork. Site ratings and provider ids as sheet rows, for the Property sheet and the Details page's More details card. */
const {
  form,
  isLocked,
  isUpdatingLock,
  handleLockToggle,
  visibleProviderIdFields,
  externalProviderIdRows,
  filledProviderIdSummary,
  clearExternalProviderId,
  communityRatingLines,
} = useEditMetadataSheet()
const { t } = useI18n()
</script>

<template>
  <SheetRow
    :label="t('book.detail.editMetadata.communityRatingsLabel')"
    field="communityRating"
    :locked="isLocked('communityRating')"
    :is-updating="isUpdatingLock"
    top
    @toggle="handleLockToggle"
  >
    <div class="flex min-h-9 flex-wrap items-center gap-1.5 px-2 py-1 sm:min-h-8">
      <template v-if="communityRatingLines.length">
        <span
          v-for="line in communityRatingLines"
          :key="line"
          class="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs text-foreground"
        >
          <Star class="size-3 text-primary" aria-hidden="true" />
          {{ line }}
        </span>
      </template>
      <span v-else class="text-sm text-muted-foreground">{{ t('book.detail.editMetadata.noProviderRatings') }}</span>
    </div>
  </SheetRow>

  <template v-if="visibleProviderIdFields.length > 0 || externalProviderIdRows.length > 0">
    <div class="flex items-center gap-2 pt-3 pb-0.5">
      <h4 class="text-[10px] font-bold tracking-[0.1em] text-muted-foreground uppercase">
        {{ t('book.detail.editMetadata.providerIds') }}
      </h4>
      <span class="text-[10px] font-semibold text-muted-foreground">{{ filledProviderIdSummary }}</span>
    </div>
    <SheetRow
      v-for="{ field, label } in visibleProviderIdFields"
      :key="field"
      :label="label"
      :field="field"
      :locked="isLocked(field)"
      :is-updating="isUpdatingLock"
      @toggle="handleLockToggle"
    >
      <IdentifierInput
        :id="`sheet-provider-id-${field}`"
        v-model="form[field]"
        :kind="IDENTIFIER_INPUT_KIND_BY_FIELD[field]"
        :class="QUIET_ID"
        :aria-label="label"
        :disabled="isLocked(field)"
      />
    </SheetRow>
    <SheetRow v-for="row in externalProviderIdRows" :key="`external-${row.key}`" :label="row.label">
      <input
        v-model="form.externalProviderIds[row.key]"
        type="text"
        autocomplete="off"
        spellcheck="false"
        maxlength="512"
        :aria-label="row.label"
        :title="row.registered ? undefined : t('book.detail.editMetadata.externalProviderUnavailable', { provider: row.label })"
        :readonly="!row.registered"
        :class="QUIET_ID"
      />
      <template #rail>
        <!-- A removed provider's id cannot be edited, since the server refuses a new value for it, but it can be cleared. -->
        <button
          v-if="!row.registered && form.externalProviderIds[row.key]"
          type="button"
          class="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
          :aria-label="t('book.detail.editMetadata.clearExternalProviderId', { provider: row.label })"
          :title="t('book.detail.editMetadata.clearExternalProviderId', { provider: row.label })"
          @click="clearExternalProviderId(row.key)"
        >
          <X class="size-3.5" aria-hidden="true" />
        </button>
      </template>
    </SheetRow>
  </template>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { BookOpen, Link, Loader2, Lock, LockOpen, Upload } from '@lucide/vue'
import type { CoverMedium } from '@bookorbit/types'
import { coverLockField } from '@/features/book/lib/cover-slots'
import { injectBookDockEditor } from '../../composables/useBookDockEditor'

const props = defineProps<{ coverUrl: string; coverMedium: CoverMedium }>()

const { t } = useI18n()
const editor = injectBookDockEditor()

const lockField = computed(() => coverLockField(props.coverMedium))
const locked = computed(() => editor.isLocked(lockField.value))
const fileInput = ref<HTMLInputElement | null>(null)
const linkOpen = ref(false)
const linkDraft = ref('')
const imageFailed = ref(false)
const linkValid = computed(() => /^https?:\/\/\S+$/i.test(linkDraft.value.trim()))

function handleImageLoad() {
  imageFailed.value = false
}

function handleImageError() {
  imageFailed.value = true
}

function handleToggleLock() {
  editor.toggleLock(lockField.value)
}

function handleChooseFile() {
  fileInput.value?.click()
}

async function handleFileChosen(event: Event) {
  const input = event.target as HTMLInputElement
  const image = input.files?.[0]
  input.value = ''
  if (image) await editor.uploadCover(image)
}

function handleToggleLink() {
  linkOpen.value = !linkOpen.value
  linkDraft.value = ''
}

async function handleUseLink() {
  if (!linkValid.value) return
  await editor.setCoverUrl(linkDraft.value.trim())
  linkOpen.value = false
  linkDraft.value = ''
}
</script>

<template>
  <section class="flex flex-col overflow-hidden rounded-xl border border-border bg-card" data-testid="book-dock-cover-card">
    <header class="flex h-7 flex-none items-center border-b border-border px-2.5">
      <h3 class="text-[10px] font-bold tracking-[0.12em] text-muted-foreground uppercase">{{ t('bookDock.editor.cover') }}</h3>
      <span class="ms-auto text-[10px] text-muted-foreground">{{ t(`bookDock.editor.coverMedium.${coverMedium}`) }}</span>
    </header>
    <div class="flex flex-col gap-2 p-2.5">
      <div
        class="relative flex w-full items-center justify-center overflow-hidden rounded-lg bg-muted"
        :class="coverMedium === 'audio' ? 'aspect-square' : 'aspect-[2/3]'"
      >
        <img
          v-show="!imageFailed"
          :src="coverUrl"
          alt=""
          class="size-full object-cover"
          data-testid="book-dock-cover-image"
          @load="handleImageLoad"
          @error="handleImageError"
        />
        <BookOpen v-if="imageFailed" class="size-8 text-muted-foreground" aria-hidden="true" />
        <button
          type="button"
          class="absolute top-1.5 right-1.5 inline-flex size-7 items-center justify-center rounded-md border backdrop-blur-sm transition-colors sm:size-6"
          :class="
            locked
              ? 'border-primary/30 bg-primary/25 text-primary hover:bg-primary/35'
              : 'border-transparent bg-background/60 text-muted-foreground hover:bg-background/80 hover:text-foreground'
          "
          :aria-label="
            locked
              ? t('book.detail.editMetadata.unlockField', { field: t('bookDock.editor.cover') })
              : t('book.detail.editMetadata.lockField', { field: t('bookDock.editor.cover') })
          "
          @click="handleToggleLock"
        >
          <Lock v-if="locked" class="size-3.5" aria-hidden="true" />
          <LockOpen v-else class="size-3.5" aria-hidden="true" />
        </button>
      </div>

      <div class="flex gap-1.5">
        <button
          type="button"
          class="flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-input bg-background text-xs transition-colors hover:bg-muted disabled:opacity-50"
          :disabled="editor.coverUploading.value"
          data-testid="book-dock-cover-upload"
          @click="handleChooseFile"
        >
          <Loader2 v-if="editor.coverUploading.value" class="size-3.5 animate-spin" aria-hidden="true" />
          <Upload v-else class="size-3.5" aria-hidden="true" />
          {{ t('bookDock.editor.coverUpload') }}
        </button>
        <button
          type="button"
          class="flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-input bg-background text-xs transition-colors hover:bg-muted"
          :aria-expanded="linkOpen"
          data-testid="book-dock-cover-link"
          @click="handleToggleLink"
        >
          <Link class="size-3.5" aria-hidden="true" />
          {{ t('bookDock.editor.coverLink') }}
        </button>
        <input ref="fileInput" type="file" accept="image/*" class="hidden" @change="handleFileChosen" />
      </div>

      <form v-if="linkOpen" class="flex flex-col gap-1.5" @submit.prevent="handleUseLink">
        <input
          v-model="linkDraft"
          type="url"
          inputmode="url"
          :placeholder="t('bookDock.editor.coverLinkPlaceholder')"
          class="h-8 w-full rounded-lg border border-input bg-background px-2.5 text-xs outline-none focus:ring-1 focus:ring-ring"
          data-testid="book-dock-cover-link-input"
        />
        <button
          type="submit"
          class="h-7 rounded-lg bg-primary text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          :disabled="!linkValid"
        >
          {{ t('bookDock.editor.coverLinkUse') }}
        </button>
      </form>
      <p v-if="editor.coverError.value" class="text-xs text-destructive" role="alert">{{ editor.coverError.value }}</p>
      <p class="text-[11px] leading-snug text-muted-foreground">{{ t('bookDock.editor.coverHint') }}</p>
    </div>
  </section>
</template>

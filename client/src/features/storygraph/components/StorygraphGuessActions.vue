<script setup lang="ts">
import { ref } from 'vue'
import { Check, ExternalLink, Loader2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { confirmStorygraphLink } from '../api/storygraph-links.api'

const props = defineProps<{ bookId: number; storygraphBookId: string; url: string; disabled: boolean }>()
const emit = defineEmits<{ changed: [] }>()

const confirming = ref(false)

async function handleConfirm() {
  confirming.value = true
  try {
    if (await confirmStorygraphLink(props.bookId, props.storygraphBookId)) toast.success('Linked')
    else toast.info('This link has changed')
    emit('changed')
  } catch {
    toast.error('Failed to confirm the link')
  } finally {
    confirming.value = false
  }
}
</script>

<template>
  <div class="flex flex-wrap gap-2">
    <Button size="sm" type="button" :disabled="disabled || confirming" @click="handleConfirm">
      <Loader2 v-if="confirming" class="size-3 animate-spin" />
      <Check v-else class="size-3" />
      This is right
    </Button>
    <Button as="a" variant="outline" size="sm" :href="url" target="_blank" rel="noopener">
      <ExternalLink class="size-3" />
      Open on StoryGraph
    </Button>
  </div>
</template>

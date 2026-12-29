<script setup lang="ts">
import type { ProviderFieldGuide } from '../lib/provider-rows'

defineProps<{ guide: ProviderFieldGuide }>()
</script>

<template>
  <section
    class="max-w-2xl rounded-md border border-border bg-background px-3.5 py-3 text-xs leading-snug text-muted-foreground"
    :aria-label="guide.title"
  >
    <p class="font-medium text-foreground">{{ guide.title }}</p>
    <ol class="mt-2 flex list-decimal flex-col gap-1.5 pl-5">
      <li v-for="step in guide.steps" :key="step.text">
        {{ step.text }}
        <code v-if="step.code" class="mt-1 block w-fit rounded-md border border-border bg-muted px-2 py-1 font-mono text-foreground">{{
          step.code
        }}</code>
      </li>
    </ol>
    <p v-if="guide.note" class="mt-2">{{ guide.note }}</p>
  </section>
</template>

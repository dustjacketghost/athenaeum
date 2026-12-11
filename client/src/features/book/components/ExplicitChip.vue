<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>

<template>
  <span
    class="inline-flex items-center gap-1 rounded-xs border border-destructive/45 bg-destructive/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-destructive uppercase"
    :title="t('book.explicit.title')"
    data-testid="explicit-chip"
  >
    <span class="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
    {{ t('book.explicit.label') }}
  </span>
</template>

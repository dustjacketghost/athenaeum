<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>

<template>
  <span
    class="flex items-center justify-center rounded-[4px] bg-destructive/90 px-[5px] py-[3px] text-[10px] leading-none font-extrabold text-destructive-foreground"
    :title="t('book.explicit.title')"
    :aria-label="t('book.explicit.title')"
    data-testid="card-explicit-badge"
    >{{ t('book.explicit.badge') }}</span
  >
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ inline?: boolean }>()

const { t } = useI18n()

const sizeClass = computed(() => (props.inline ? 'shrink-0 px-[4px] py-[2px] text-[9px]' : 'px-[5px] py-[3px] text-[10px]'))
</script>

<template>
  <span
    class="flex items-center justify-center rounded-[4px] bg-destructive/90 leading-none font-extrabold text-destructive-foreground"
    :class="sizeClass"
    :title="t('book.explicit.title')"
    :aria-label="t('book.explicit.title')"
    data-testid="card-explicit-badge"
    >{{ t('book.explicit.badge') }}</span
  >
</template>

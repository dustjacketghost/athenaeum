<script setup lang="ts">
import { computed } from 'vue'
import PaginationNav from '@/components/PaginationNav.vue'
import { formatNumber } from '@/i18n/formatters'

const props = defineProps<{ page: number; pageSize: number; total: number }>()
const emit = defineEmits<{ 'update:page': [page: number] }>()

const totalPages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)))
const range = computed(() => {
  const from = (props.page - 1) * props.pageSize + 1
  const to = Math.min(props.total, props.page * props.pageSize)
  return `${formatNumber(from)}-${formatNumber(to)} of ${formatNumber(props.total)}`
})

function handlePage(page: number) {
  emit('update:page', page)
}
</script>

<template>
  <div v-if="totalPages > 1" class="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
    <p class="text-xs text-muted-foreground tabular-nums">{{ range }}</p>
    <PaginationNav :page="page" :total-pages="totalPages" @update:page="handlePage" />
  </div>
</template>

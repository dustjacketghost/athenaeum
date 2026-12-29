<script setup lang="ts">
import { computed } from 'vue'
import { shownCawpileScore } from '../../lib/cawpile-card-score'
import CawpileScoreStar from '../cawpile/CawpileScoreStar.vue'
import PersonalRatingStars from '../PersonalRatingStars.vue'

const props = defineProps<{
  value: number | null
  cawpileScore?: number | null
  isReadOnly?: boolean
}>()

const emit = defineEmits<{ save: [value: number | null] }>()

const score = computed(() => shownCawpileScore(props.cawpileScore))

function handleRate(rating: number | null) {
  emit('save', rating)
}
</script>

<template>
  <CawpileScoreStar v-if="score !== null" :score="score" :stars="value" :size="13" />
  <PersonalRatingStars v-else :rating="value" :interactive="!isReadOnly" :size="13" @rate="handleRate" />
</template>

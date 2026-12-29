<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Check, ChevronDown, Lock } from '@lucide/vue'
import { formatNumber } from '@/i18n/formatters'
import PersonalRatingStars from '@/features/book/components/PersonalRatingStars.vue'
import CawpileBookRating from '@/features/book/components/cawpile/CawpileBookRating.vue'
import CawpileRatingControl from '@/features/book/components/cawpile/CawpileRatingControl.vue'
import HeroReadingProgress from '@/features/book/components/detail/details/HeroReadingProgress.vue'
import { STATUS_COLORS, STATUS_ICONS } from '@/features/book/composables/useBookStatus'
import { readStatusLabel } from '@/features/book/lib/read-status-label'
import { currentRatingScale } from '@/features/book/lib/rating-scale'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useBookDetailsLayout } from '../context'

/** Fork. Your rating, CAWPILE and reading status on one line, wrapping only when the space runs out. */
const ctx = useBookDetailsLayout()
const { t } = useI18n()
const { setRating, persistCawpile, handleSetReadStatus } = ctx
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-2.5 gap-y-2" data-test="layout-rating-row">
    <CawpileBookRating
      :key="ctx.book.id"
      :cawpile="ctx.localCawpile"
      :stars="ctx.localRating"
      :readonly="ctx.isRatingLocked"
      :disabled="ctx.isSavingRating"
      :persist="persistCawpile"
    >
      <span class="inline-flex items-center gap-1">
        <PersonalRatingStars
          :rating="ctx.localRating"
          :interactive="!ctx.isRatingLocked"
          :disabled="ctx.isSavingRating"
          :size="18"
          @rate="setRating"
        />
        <span v-if="ctx.localRating !== null && currentRatingScale !== 'ten'" class="text-xs tabular-nums text-muted-foreground">{{
          formatNumber(ctx.localRating)
        }}</span>
      </span>
      <CawpileRatingControl
        v-if="ctx.cawpileEnabled"
        :cawpile="ctx.localCawpile"
        :stars="ctx.localRating"
        :readonly="ctx.isRatingLocked"
        :disabled="ctx.isSavingRating"
        :persist="persistCawpile"
      />
    </CawpileBookRating>
    <Tooltip v-if="ctx.isRatingLocked">
      <TooltipTrigger as-child>
        <span class="rounded-full bg-primary/10 p-1 text-primary">
          <Lock class="size-3" aria-hidden="true" />
        </span>
      </TooltipTrigger>
      <TooltipContent>{{ t('book.detail.details.ratingLocked') }}</TooltipContent>
    </Tooltip>
    <span class="h-4 w-px bg-border" aria-hidden="true" />
    <DropdownMenu>
      <DropdownMenuTrigger as-child>
        <button type="button" class="flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <component :is="STATUS_ICONS[ctx.localReadStatus ?? 'unread']" class="size-3.5" :class="STATUS_COLORS[ctx.localReadStatus ?? 'unread']" />
          {{ readStatusLabel(ctx.localReadStatus ?? 'unread') }}
          <ChevronDown class="size-3 opacity-60" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem v-for="status in ctx.readStatusOptions" :key="status" @click="handleSetReadStatus(status)">
          <component :is="STATUS_ICONS[status]" class="mr-2 size-4" :class="STATUS_COLORS[status]" />
          {{ readStatusLabel(status) }}
          <Check v-if="ctx.localReadStatus === status" class="ml-auto size-3 text-primary" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <HeroReadingProgress v-if="ctx.heroProgress !== null" :percentage="ctx.heroProgress" />
  </div>
</template>

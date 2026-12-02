<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { MoreVertical, PanelRight } from '@lucide/vue'
import type { BookCardLinkInfo } from '@bookorbit/types'
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import BookCardFormatStripes from './BookCardFormatStripes.vue'
import BookCardLabel from './BookCardLabel.vue'
import type { CardDockAction } from './BookCardHoverPanel.vue'

/**
 * The hover look from before the dock: the whole cover dims, quick view sits in the top corner, the
 * card's centre button stays the main action, and title, author and the actions menu sit at the foot.
 * It takes the dock panel's props and menu slot so the card can swap one for the other.
 */
withDefaults(
  defineProps<{
    action?: CardDockAction
    ownKeys: string[]
    linked?: BookCardLinkInfo | null
    showFormats: boolean
    /** Null leaves title and author to the label row below the cover. */
    title: string | null
    author: string | null
    showMenu: boolean
    menuLabel: string
  }>(),
  { linked: null, action: undefined },
)

const emit = defineEmits<{
  primary: [event: MouseEvent]
  'quick-view': []
  author: [event: MouseEvent]
  'menu-open-change': [open: boolean]
}>()

const { t } = useI18n()

function handleQuickView() {
  emit('quick-view')
}

function handleAuthor(event: MouseEvent) {
  emit('author', event)
}

function handleMenuOpenChange(open: boolean) {
  emit('menu-open-change', open)
}
</script>

<template>
  <div class="flex min-w-0 items-end gap-2" data-testid="grid-card-classic-hover">
    <div
      class="pointer-events-none absolute inset-0 -z-10"
      :class="title !== null ? 'bg-black/70' : 'bg-black/20'"
      aria-hidden="true"
      data-testid="grid-card-classic-dim"
    />

    <Tooltip>
      <TooltipTrigger as-child>
        <button
          type="button"
          class="absolute end-[clamp(6px,5cqi,12px)] top-[clamp(6px,5cqi,12px)] rounded-[2.5cqi] bg-black/50 p-[3cqi] text-white transition-colors hover:bg-black/30"
          :aria-label="t('book.actions.quickView')"
          data-testid="grid-card-quick-view"
          @click.stop="handleQuickView"
        >
          <PanelRight class="size-[12cqi]" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent>{{ t('book.actions.quickView') }}</TooltipContent>
    </Tooltip>

    <div class="flex min-w-0 flex-1 flex-col">
      <BookCardFormatStripes v-if="showFormats" class="mb-1" :own-keys="ownKeys" :linked="linked" />
      <template v-if="title !== null">
        <BookCardLabel
          as="p"
          :text="title"
          :lines="2"
          class="min-w-0 text-xs leading-tight font-semibold text-cover-chip-foreground"
          data-testid="grid-card-hover-title"
        />
        <BookCardLabel
          v-if="author"
          :text="author"
          class="w-full text-[10px] text-cover-chip-foreground"
          data-testid="grid-card-hover-author"
          @activate="handleAuthor"
        />
      </template>
    </div>

    <DropdownMenu v-if="showMenu" @update:open="handleMenuOpenChange">
      <DropdownMenuTrigger as-child>
        <button
          type="button"
          class="shrink-0 rounded-md bg-black/40 px-0.75 py-1.5 text-white transition-colors hover:bg-white/30"
          :aria-label="menuLabel"
          data-testid="grid-card-dock-menu"
        >
          <MoreVertical class="size-3.5" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <slot name="menu" />
    </DropdownMenu>
  </div>
</template>

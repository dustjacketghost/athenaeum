<script setup lang="ts">
import 'vue-sonner/style.css'
import { Toaster as Sonner } from 'vue-sonner'

/**
 * Fork. An open sheet or dialog takes away clicks outside itself and closes on a press outside it,
 * so a toast's Undo raised from inside one could not be pressed. Toasts take clicks again, and a
 * press on one stops here so the sheet underneath does not count it as a press outside.
 */
function keepLayersOpen(event: PointerEvent) {
  event.stopPropagation()
}
</script>

<template>
  <Sonner
    class="toaster group"
    v-bind="$attrs"
    :toast-options="{
      classes: {
        toast:
          'group toast pointer-events-auto group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg',
        description: 'group-[.toast]:text-muted-foreground',
        actionButton: 'group-[.toast]:bg-primary group-[.toast]:text-primary-foreground',
        cancelButton: 'group-[.toast]:bg-muted group-[.toast]:text-muted-foreground',
      },
    }"
    @pointerdown="keepLayersOpen"
  />
</template>

<script setup lang="ts">
import 'vue-sonner/style.css'
import { Check, Info, LoaderCircle, TriangleAlert, X } from '@lucide/vue'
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
  <!-- Pills differ in width, so a collapsed stack would show the wide ones sticking out behind. -->
  <Sonner class="toaster group" expand v-bind="$attrs" :toast-options="{ classes: { toast: 'pointer-events-auto' } }" @pointerdown="keepLayersOpen">
    <template #success-icon><Check aria-hidden="true" /></template>
    <template #error-icon><X aria-hidden="true" /></template>
    <template #warning-icon><TriangleAlert aria-hidden="true" /></template>
    <template #info-icon><Info aria-hidden="true" /></template>
    <template #loading-icon><LoaderCircle class="animate-spin motion-reduce:animate-none" aria-hidden="true" /></template>
  </Sonner>
</template>

<!-- Sonner's own stylesheet is unlayered and beats utility classes, so its parts are restyled here. -->
<style>
.toaster[data-sonner-toaster] {
  font-family: inherit;
}
.toaster [data-sonner-toast][data-styled='true'] {
  --tone: var(--primary);
  left: 0;
  right: 0;
  width: fit-content;
  max-width: 100%;
  min-height: 3.125rem;
  margin-inline: auto;
  padding: 0.5rem 1.125rem 0.5rem 0.5rem;
  gap: 0.75rem;
  border: 1px solid var(--border);
  border-radius: 1.625rem;
  background: var(--popover);
  color: var(--popover-foreground);
  font-size: 0.875rem;
  box-shadow: 0 10px 30px rgb(0 0 0 / 0.25);
}
[dir='rtl'] .toaster [data-sonner-toast][data-styled='true'] {
  padding: 0.5rem 0.5rem 0.5rem 1.125rem;
}
.toaster [data-sonner-toast][data-styled='true']:not(:has(> [data-icon])) {
  padding-inline-start: 1.125rem;
}
.toaster [data-sonner-toast][data-styled='true']:has(> [data-button]) {
  padding-inline-end: 0.625rem;
}
.toaster [data-sonner-toast][data-styled='true'][data-type='error'] {
  --tone: var(--destructive);
}
.toaster [data-sonner-toast][data-styled='true'][data-type='warning'] {
  --tone: var(--color-amber-500);
}
.toaster [data-sonner-toast][data-styled='true'][data-type='info'] {
  --tone: var(--ct-primary-2, var(--primary));
}
.toaster [data-sonner-toast][data-styled='true']:focus-visible {
  box-shadow: 0 0 0 2px var(--ring);
}
.toaster [data-sonner-toast][data-styled='true'] [data-icon] {
  justify-content: center;
  width: 2rem;
  height: 2rem;
  margin: 0;
  border-radius: 9999px;
  background: color-mix(in oklab, var(--tone) 16%, transparent);
  color: var(--tone);
}
.toaster [data-sonner-toast][data-styled='true'] [data-icon] svg {
  width: 1rem;
  height: 1rem;
  margin: 0;
}
.toaster [data-sonner-toast][data-styled='true'] [data-title] {
  line-height: 1.35;
}
.toaster [data-sonner-toast][data-styled='true'] [data-description] {
  color: var(--muted-foreground);
  font-size: 0.75rem;
}
.toaster [data-sonner-toast][data-styled='true'] [data-button] {
  height: 1.875rem;
  padding-inline: 0.75rem;
  border-radius: 9999px;
  background-color: var(--primary);
  background-image: linear-gradient(90deg, var(--primary), var(--ct-primary-2, var(--primary)));
  color: var(--primary-foreground);
  font-size: 0.75rem;
  font-weight: 600;
}
.toaster [data-sonner-toast][data-styled='true'] [data-button][data-cancel] {
  background: var(--muted);
  color: var(--muted-foreground);
}
.toaster [data-sonner-toast][data-styled='true'] [data-button]:focus-visible {
  box-shadow: 0 0 0 2px var(--ring);
}
.toaster [data-sonner-toast][data-styled='true'] [data-close-button] {
  border-color: var(--border);
  background: var(--popover);
  color: var(--muted-foreground);
}
/* Sonner's phone layout pushes a full-width list in by one margin, so centring has to allow for both. */
@media (max-width: 600px) {
  .toaster [data-sonner-toast][data-styled='true'] {
    right: calc(var(--mobile-offset-left) * 2);
    max-width: calc(100% - var(--mobile-offset-left) * 2);
  }
}
</style>

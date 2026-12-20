<script setup lang="ts">
const { y, editingSwitch = false } = defineProps<{ y: number; editingSwitch?: boolean }>()
</script>

<template>
  <g>
    <g v-if="editingSwitch" data-testid="sketch-editing-switch">
      <rect x="8" :y="y" width="32" height="9" rx="2.5" class="fill-none stroke-primary/60" stroke-width="0.75" />
      <rect x="11" :y="y + 2.5" width="9" height="4" rx="2" class="fill-primary" />
      <rect x="23" :y="y + 3.5" width="13" height="2" rx="1" class="fill-foreground/70" />
    </g>
    <rect :x="editingSwitch ? 44 : 8" :y="y" width="30" height="9" rx="2.5" class="fill-none stroke-border" stroke-width="0.75" />
    <rect :x="editingSwitch ? 48 : 12" :y="y + 3.5" width="9" height="2" rx="1" class="fill-muted-foreground/60" />
    <rect :x="editingSwitch ? 59 : 23" :y="y + 3.5" width="11" height="2" rx="1" class="fill-success/80" />
    <rect x="102" :y="y" width="40" height="9" rx="2.5" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="146" :y="y" width="42" height="9" rx="2.5" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="192" :y="y" width="24" height="9" rx="2.5" class="fill-primary" />
    <rect x="220" :y="y" width="26" height="9" rx="2.5" class="fill-warning" />
    <rect x="250" :y="y" width="9" height="9" rx="2" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="262" :y="y" width="9" height="9" rx="2" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="274" :y="y" width="9" height="9" rx="2" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="286" :y="y" width="26" height="9" rx="2.5" class="fill-primary/35" />
  </g>
</template>

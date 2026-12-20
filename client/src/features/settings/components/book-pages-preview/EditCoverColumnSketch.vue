<template>
  <g>
    <rect x="15" y="34" width="38" height="48" rx="2" class="fill-card" />
    <rect x="15" y="34" width="38" height="48" rx="2" class="fill-primary/70 stroke-primary" stroke-width="1.2" />
    <rect x="28" y="85" width="12" height="2" rx="1" class="fill-primary" />
    <rect x="16" y="91" width="36" height="34" rx="2" class="fill-muted-foreground/30" />
    <rect x="26" y="128" width="16" height="2" rx="1" class="fill-muted-foreground/50" />
    <rect x="8" y="135" width="52" height="8" rx="2" class="fill-muted" />
    <rect x="9" y="136" width="25" height="6" rx="1.5" class="fill-background" />
    <rect x="8" y="147" width="52" height="8" rx="2" class="fill-none stroke-border" stroke-width="0.75" stroke-dasharray="2 1.5" />
    <rect x="8" y="159" width="52" height="8" rx="2" class="fill-none stroke-border" stroke-width="0.75" />
    <rect x="8" y="171" width="52" height="25" rx="3" class="fill-none stroke-border" stroke-width="0.75" />
    <rect v-for="i in 4" :key="i" x="12" :y="171 + i * 5" width="16" height="1.5" rx="0.75" class="fill-muted-foreground/45" />
    <rect v-for="i in 4" :key="`v${i}`" x="42" :y="171 + i * 5" width="14" height="1.5" rx="0.75" class="fill-foreground/50" />
  </g>
</template>

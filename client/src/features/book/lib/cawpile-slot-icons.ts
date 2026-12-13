import type { Component } from 'vue'
import { CloudSun, Eye, PenLine, Puzzle, Route, Smile, UserRound } from '@lucide/vue'
import type { CawpileSlot } from '@bookorbit/types'

/** Fork: the icon each CAWPILE slot shows in the rating chip, the same ones the filter and sort menus use. */
export const CAWPILE_SLOT_ICONS: Record<CawpileSlot, Component> = {
  c: UserRound,
  a: CloudSun,
  w: PenLine,
  p: Route,
  i: Eye,
  l: Puzzle,
  e: Smile,
}

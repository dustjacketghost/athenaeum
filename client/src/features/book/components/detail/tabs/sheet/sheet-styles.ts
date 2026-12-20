/**
 * Fork. Field styles shared by the Property sheet and the fields the Details layouts draw while editing.
 * Fields sit flat and only draw a box on hover or focus. An empty one keeps a dashed outline, the same cue the
 * original layout uses for a missing value.
 */
export const QUIET_CONTROL =
  'w-full h-9 sm:h-8 rounded-md border bg-transparent px-2 text-sm outline-none transition-colors hover:border-input focus:border-input focus:bg-background focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50'
export const NUMBER_CONTROL = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'
export const QUIET_CHIPS =
  'min-h-9! sm:min-h-8! px-2! py-1! border-transparent! bg-transparent! hover:border-input! focus-within:border-input! focus-within:bg-background!'
export const QUIET_BOX = 'flex h-9 items-center rounded-md px-2 sm:h-8'
export const QUIET_ID =
  'h-8 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 font-mono text-xs outline-none transition-colors hover:border-input focus:border-input focus:bg-background focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 sm:h-7'
export const GROUP_HEADING = 'pt-4 pb-1 text-[10px] font-bold tracking-[0.14em] text-primary uppercase first:pt-1'

export function quiet(isEmpty: boolean, mono = false): string {
  return `${QUIET_CONTROL} ${isEmpty ? 'border-dashed border-input' : 'border-transparent'}${mono ? ' font-mono' : ''}`
}

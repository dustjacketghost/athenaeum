/** The library editor's control look, so the Book Dock editor reads the same. */
export const FIELD_CONTROL_CLASS =
  'w-full h-10 sm:h-8 rounded-lg border border-input bg-background px-3 pr-11 text-sm outline-none focus:ring-1 focus:ring-ring transition-shadow disabled:opacity-50 disabled:cursor-not-allowed'

/** The lock button sits where a browser draws number spinners. */
export const NUMBER_CONTROL_CLASS =
  '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'

/** An unset field reads as a dashed outline, a shape rather than a colour. */
export function controlClass(isEmpty: boolean, mono = false): string {
  return `${FIELD_CONTROL_CLASS}${mono ? ' font-mono' : ''}${isEmpty ? ' border-dashed' : ''}`
}

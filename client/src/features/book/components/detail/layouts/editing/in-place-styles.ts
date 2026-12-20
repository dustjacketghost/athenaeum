/**
 * Fork. Field styles for editing on the Details page: no boxes, a dashed underline that turns solid in the theme
 * colour while typing, so the page keeps its look and every editable value is easy to spot.
 */
export const DASHED =
  'w-full min-w-0 rounded-none border-0 border-b border-dashed border-input bg-transparent px-0.5 py-0.5 text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-foreground/40 focus:border-solid focus:border-primary disabled:cursor-not-allowed disabled:opacity-60'
export const DASHED_CHIPS =
  'min-h-9! rounded-none! border-0! border-b! border-dashed! border-input! bg-transparent! px-0.5! py-1! hover:border-foreground/40! focus-within:border-solid! focus-within:border-primary!'
export const NUMBER_PLAIN = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MissingResourceCleanupResult, UnavailableBook } from '@bookorbit/types'

import { i18n } from '@/i18n'
import { TooltipProvider } from '@/components/ui/tooltip'
import UnavailableBooksDialog from './UnavailableBooksDialog.vue'

const { getUnavailableBooks, cleanMissingBooks, push } = vi.hoisted(() => ({
  getUnavailableBooks: vi.fn<(ids: number[]) => Promise<UnavailableBook[]>>(),
  cleanMissingBooks: vi.fn<(body: { bookIds: number[] }) => Promise<Partial<MissingResourceCleanupResult>>>(),
  push: vi.fn<(to: string) => void>(),
}))
vi.mock('../api/unavailable-books', () => ({ getUnavailableBooks }))
vi.mock('@/features/tools/api/missing-resources', () => ({ cleanMissingBooks }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('vue-sonner', () => ({
  toast: { success: vi.fn<(message: string) => void>(), info: vi.fn<(message: string) => void>(), error: vi.fn<(message: string) => void>() },
}))

function book(id: number, overrides: Partial<UnavailableBook> = {}): UnavailableBook {
  return {
    id,
    title: `Book ${id}`,
    authors: ['Ann Author'],
    libraryId: 1,
    libraryName: 'Fiction',
    formats: ['epub'],
    missing: true,
    canRemove: true,
    ...overrides,
  }
}

const NAMED = [1, 2, 3].map((id) => ({ id, title: `Named ${id}` }))

async function open(books = NAMED) {
  const onClose = vi.fn<() => void>()
  const wrapper = mount(
    {
      components: { TooltipProvider, UnavailableBooksDialog },
      setup: () => ({ books, onClose }),
      template: '<TooltipProvider><UnavailableBooksDialog :books="books" @close="onClose" /></TooltipProvider>',
    },
    { global: { plugins: [i18n] }, attachTo: document.body },
  )
  await flushPromises()
  return { wrapper, onClose }
}

function button(label: string): HTMLButtonElement {
  const match = [...document.querySelectorAll('button')].find((el) => el.getAttribute('aria-label') === label || el.textContent?.trim() === label)
  if (!match) throw new Error(`No button ${label}`)
  return match
}

describe('UnavailableBooksDialog', () => {
  let current: Awaited<ReturnType<typeof open>> | null = null

  beforeEach(() => vi.clearAllMocks())
  afterEach(() => {
    current?.wrapper.unmount()
    current = null
    document.body.innerHTML = ''
  })

  it('says how each named book stands now', async () => {
    getUnavailableBooks.mockResolvedValue([book(1), book(2, { missing: false, canRemove: false })])
    current = await open()

    expect(getUnavailableBooks).toHaveBeenCalledWith([1, 2, 3])
    const rows = [...document.querySelectorAll('li')].map((row) => row.textContent)
    expect(rows[0]).toContain('Book 1')
    expect(rows[0]).toContain('Missing from disk')
    expect(rows[1]).toContain('Back in your library')
    expect(rows[2]).toContain('Named 3')
    expect(rows[2]).toContain('No longer in your library')
  })

  it('opens a book and gets out of the way', async () => {
    getUnavailableBooks.mockResolvedValue([book(1)])
    current = await open(NAMED.slice(0, 1))
    document.querySelector<HTMLButtonElement>('li button')!.click()

    expect(push).toHaveBeenCalledWith('/book/1')
    expect(current.onClose).toHaveBeenCalled()
  })

  it('removes a book only after a confirm, then reads the list again', async () => {
    getUnavailableBooks.mockResolvedValueOnce([book(1)]).mockResolvedValueOnce([])
    cleanMissingBooks.mockResolvedValue({ cleaned: 1, stillOnDisk: 0 })
    current = await open(NAMED.slice(0, 1))

    button('Remove Book 1 from the library').click()
    await flushPromises()
    expect(cleanMissingBooks).not.toHaveBeenCalled()

    button('Remove').click()
    await flushPromises()
    expect(cleanMissingBooks).toHaveBeenCalledWith({ bookIds: [1] })
    expect(document.querySelector('li')?.textContent).toContain('No longer in your library')
  })

  it('offers no removal to someone who may not remove books', async () => {
    getUnavailableBooks.mockResolvedValue([book(1, { canRemove: false }), book(2, { canRemove: false })])
    current = await open(NAMED.slice(0, 2))
    expect(document.body.innerHTML).not.toContain('Remove Book 1 from the library')
    expect(document.body.innerHTML).not.toContain('Remove all 2')
  })
})

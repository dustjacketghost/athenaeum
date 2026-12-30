import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useHubList } from '../composables/useHubList'

interface Row {
  id: number
}
interface Page {
  books: Row[]
  total: number
  nextOffset?: number
}

describe('a list in Discover’s settings', () => {
  const [one, two, three] = [{ id: 1 }, { id: 2 }, { id: 3 }] as const

  it('asks for the next page from where the server’s shorter list now is, counting each row once', async () => {
    const fetchPage = vi.fn<(offset: number) => Promise<Page>>().mockResolvedValueOnce({ books: [one, two], total: 3, nextOffset: 2 })
    const list = useHubList(fetchPage)
    await list.load()
    const [first] = list.books.value
    list.drop(first!)
    list.drop(first!)
    fetchPage.mockResolvedValueOnce({ books: [three], total: 2 })
    await list.load(true)
    expect(fetchPage).toHaveBeenLastCalledWith(1)
    expect(list.books.value).toEqual([two, three])
    expect(list.hasMore.value).toBe(false)
  })

  it('asks again for a page that was on its way while a row left', async () => {
    const fetchPage = vi.fn<(offset: number) => Promise<Page>>().mockResolvedValueOnce({ books: [one, two], total: 3, nextOffset: 2 })
    const list = useHubList(fetchPage)
    await list.load()
    fetchPage.mockResolvedValueOnce({ books: [], total: 2 }).mockResolvedValueOnce({ books: [three], total: 2 })
    const more = list.load(true)
    list.drop(list.books.value[0]!)
    await more
    expect(fetchPage.mock.calls).toEqual([[0], [2], [1]])
    expect(list.books.value).toEqual([two, three])
    expect(list.loading.value).toBe(false)
  })

  it('lets a full read replace a page still on its way', async () => {
    let answer!: (page: Page) => void
    const fetchPage = vi.fn<(offset: number) => Promise<Page>>().mockResolvedValueOnce({ books: [one], total: 2, nextOffset: 1 })
    const list = useHubList(fetchPage)
    await list.load()
    fetchPage.mockReturnValueOnce(new Promise((resolve) => (answer = resolve))).mockResolvedValueOnce({ books: [two], total: 1 })
    const more = list.load(true)
    await list.load()
    answer({ books: [three], total: 2 })
    await more
    await flushPromises()
    expect(list.books.value).toEqual([two])
    expect(list.loading.value).toBe(false)
  })
})

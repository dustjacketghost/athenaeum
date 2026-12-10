import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { YearReviewResponse } from '@bookorbit/types'

const mocks = vi.hoisted(() => ({
  getYearReview: vi.fn<(year: number) => Promise<YearReviewResponse>>(),
  route: { params: {} as Record<string, string> },
  replace: vi.fn<(to: unknown) => Promise<void>>(),
}))

vi.mock('../api/year-review', () => ({ getYearReview: mocks.getYearReview }))
vi.mock('vue-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-router')>()),
  useRoute: () => mocks.route,
  useRouter: () => ({ replace: mocks.replace }),
}))

import YearReviewView from '../views/YearReviewView.vue'

const book = { bookId: 7, title: 'The Long Way', authors: ['Ann Writer'], hasCover: false, coverVersion: null }

function review(overrides: Partial<YearReviewResponse> = {}): YearReviewResponse {
  return {
    year: 2025,
    timezone: 'UTC',
    generatedAt: '2026-12-10T00:00:00Z',
    throughDay: '2025-12-31',
    partial: false,
    totals: {
      booksFinished: 12,
      reads: 13,
      rereads: 1,
      pages: 3400,
      totalSeconds: 360000,
      readingSeconds: 90000,
      listeningSeconds: 270000,
      activeDays: 200,
      sessions: 400,
      booksOpened: 15,
      highlights: 8,
      notes: 2,
    },
    previousYear: { year: 2024, booksFinished: 8, totalSeconds: 300000 },
    goal: { target: 20, reached: 12, metOn: null },
    dailyMinutes: [],
    months: Array.from({ length: 12 }, (_, i) => ({ month: i + 1, seconds: 30000, readingSeconds: 7500, listeningSeconds: 22500, booksFinished: 1 })),
    hours: Array(24).fill(0),
    weekdays: Array(7).fill(0),
    busiestMonth: 3,
    busiestHour: 21,
    busiestWeekday: 0,
    busiestDay: { day: '2025-03-14', seconds: 18000 },
    longestStreak: { days: 21, startDay: '2025-03-01', endDay: '2025-03-21' },
    longestSession: { seconds: 14400, day: '2025-03-14', book },
    finishedBooks: [{ ...book, endedOn: '2025-02-01', pageCount: 300, rating: 4.5 }],
    topBooks: [{ ...book, seconds: 36000 }],
    topGenres: [{ name: 'Fantasy', seconds: 200000, books: 6 }],
    topAuthors: [{ authorId: 3, name: 'Ann Writer', hasPhoto: false, seconds: 100000, books: 3 }],
    highlight: {
      annotationId: 1,
      text: 'All we have to decide is what to do with the time.',
      note: null,
      chapterTitle: null,
      color: 'yellow',
      createdAt: '2025-03-14T00:00:00Z',
      starred: true,
      book,
    },
    mostHighlightedBook: null,
    personality: {
      code: 'listener',
      traits: {
        nightShare: 0,
        morningShare: 0,
        listeningShare: 0.75,
        weekendShare: 0,
        activeDayShare: 0.5,
        topAuthorShare: 0.2,
        medianSessionMinutes: 40,
        genreCount: 4,
        topGenreShare: 0.5,
        booksPerMonth: 1,
      },
    },
    ...overrides,
  }
}

const stubs = { RouterLink: { props: ['to'], template: '<a><slot /></a>' }, BookCoverImage: true }

describe('YearReviewView', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 10))
    mocks.route.params = { year: '2025' }
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it("shows the reader's year", async () => {
    mocks.getYearReview.mockResolvedValue(review())
    const wrapper = mount(YearReviewView, { global: { stubs } })
    await flushPromises()

    expect(mocks.getYearReview).toHaveBeenCalledWith(2025)
    expect(wrapper.get('[data-testid="year-review-books"]').text()).toBe('12')
    expect(wrapper.get('[data-testid="year-review-compare"]').text()).toContain('+50%')
    expect(wrapper.get('[data-testid="year-review-personality"]').text()).toContain('Listener')
    expect(wrapper.get('[data-testid="year-review-goal"]').text()).toContain('12 of 20')
    expect(wrapper.get('[data-testid="year-review-highlight"]').text()).toContain('what to do with the time')
    expect(wrapper.get('[data-testid="year-review-top-books"]').text()).toContain('The Long Way')
    expect(wrapper.text()).toContain('21 days in a row')
    expect(wrapper.text()).toContain('Fantasy')
    expect(wrapper.get('[data-testid="year-review-finished"]').text()).toContain('1 of the 12 books you finished')
  })

  it('compares time with last year even when last year finished no books', async () => {
    const base = review()
    mocks.getYearReview.mockResolvedValue({ ...base, previousYear: { year: 2024, booksFinished: 0, totalSeconds: 300000 } })
    const wrapper = mount(YearReviewView, { global: { stubs } })
    await flushPromises()

    const compare = wrapper.get('[data-testid="year-review-compare"]').text()
    expect(compare).toContain('Time with books +20%.')
    expect(compare).not.toContain('finished in 2024')
  })

  it('moves between years with the arrows, up to this year', async () => {
    mocks.getYearReview.mockResolvedValue(review())
    const wrapper = mount(YearReviewView, { global: { stubs } })
    await flushPromises()

    await wrapper.get('[data-testid="year-review-next"]').trigger('click')
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'year-review', params: { year: '2026' } })
    await wrapper.get('[data-testid="year-review-previous"]').trigger('click')
    expect(mocks.replace).toHaveBeenCalledWith({ name: 'year-review', params: { year: '2024' } })
  })

  it('defaults to this year and disables the next arrow', async () => {
    mocks.route.params = {}
    mocks.getYearReview.mockResolvedValue(review({ year: 2026, partial: true, throughDay: '2026-12-10' }))
    const wrapper = mount(YearReviewView, { global: { stubs } })
    await flushPromises()

    expect(mocks.getYearReview).toHaveBeenCalledWith(2026)
    expect(wrapper.get('[data-testid="year-review-next"]').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Counted through December 10')
  })

  it('says so when nothing was read that year', async () => {
    const quiet = review()
    mocks.getYearReview.mockResolvedValue({ ...quiet, totals: { ...quiet.totals, booksFinished: 0, totalSeconds: 0, highlights: 0 } })
    const wrapper = mount(YearReviewView, { global: { stubs } })
    await flushPromises()

    expect(wrapper.get('[data-testid="year-review-empty"]').text()).toContain('Nothing read in 2025 yet')
  })

  it('shows an error when the year cannot load', async () => {
    mocks.getYearReview.mockRejectedValue(new Error('boom'))
    const wrapper = mount(YearReviewView, { global: { stubs } })
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toBeTruthy()
  })
})

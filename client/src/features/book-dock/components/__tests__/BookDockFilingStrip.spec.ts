import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookDockFilingProgress } from '@bookorbit/types'
import BookDockFilingStrip from '../BookDockFilingStrip.vue'

const filing: BookDockFilingProgress = { runId: 'r1', status: 'filing', total: 1240, done: 87, failed: 0, currentTitle: 'Dune' }

function mountStrip(patch: Partial<BookDockFilingProgress> = {}, canOpen = true) {
  return mount(BookDockFilingStrip, { props: { filing: { ...filing, ...patch }, canOpen } })
}

describe('BookDockFilingStrip', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the count, what is left, and opens or stops its filing', async () => {
    const wrapper = mountStrip()
    expect(wrapper.text()).toContain('Filing 87 of 1,240')
    expect(wrapper.text()).toContain('1,153 left')

    await wrapper.get('[data-testid="book-dock-filing-open"]').trigger('click')
    await wrapper.get('[data-testid="book-dock-filing-strip-stop"]').trigger('click')
    expect(wrapper.emitted('open')).toEqual([['r1']])
    expect(wrapper.emitted('stop')).toEqual([['r1']])
  })

  it('has no Show once its window is gone', () => {
    expect(mountStrip({}, false).find('[data-testid="book-dock-filing-open"]').exists()).toBe(false)
  })

  it('goes away by itself after a clean finish', async () => {
    const wrapper = mountStrip()
    await wrapper.setProps({ filing: { ...filing, status: 'finished', done: 1240 } })
    expect(wrapper.text()).toContain('1,240 filed')
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false)

    vi.advanceTimersByTime(6000)
    expect(wrapper.emitted('dismiss')).toEqual([['r1']])
  })

  it('stays until dismissed when some were not filed', async () => {
    const wrapper = mountStrip({ status: 'finished', done: 1240, failed: 2 })
    expect(wrapper.text()).toContain('1,238 filed')
    expect(wrapper.text()).toContain('2 not filed')

    vi.advanceTimersByTime(60_000)
    expect(wrapper.emitted('dismiss')).toBeUndefined()
    await wrapper.get('[aria-label="Dismiss"]').trigger('click')
    expect(wrapper.emitted('dismiss')).toEqual([['r1']])
  })
})

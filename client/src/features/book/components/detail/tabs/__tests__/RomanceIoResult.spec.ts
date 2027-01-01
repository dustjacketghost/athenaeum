import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RomanceIoBookResult } from '@bookorbit/types'
import RomanceIoResult from '../RomanceIoResult.vue'

const CHECKED = '2026-12-31T12:00:00.000Z'

const slot = { template: '<div><slot /></div>' }

function shown(result: RomanceIoBookResult | null) {
  const wrapper = mount(RomanceIoResult, {
    props: { result },
    global: { stubs: { Tooltip: slot, TooltipTrigger: slot, TooltipContent: { template: '<div data-testid="detail"><slot /></div>' } } },
  })
  const text = (id: string) => {
    const found = wrapper.find(`[data-testid="${id}"]`)
    return found.exists() ? found.text().replace(/\s+/g, ' ') : null
  }
  return { line: text('romance-io-result'), tooltip: text('detail') }
}

describe('RomanceIoResult', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-31T18:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('shows the level, with its meaning and date in the tooltip', () => {
    const { line, tooltip } = shown({ state: 'level', level: 2, label: 'Behind closed doors', checkedAt: CHECKED })
    expect(line).toContain('Romance.io 2/5')
    expect(tooltip).toBe('Behind closed doors · Dec 31')
  })

  it('leaves the date out for a level kept from an earlier look, and adds the year to an old one', () => {
    expect(shown({ state: 'level', level: 3.5, label: 'Open door', checkedAt: null }).tooltip).not.toContain('·')
    vi.setSystemTime(new Date('2027-01-02T18:00:00Z'))
    expect(shown({ state: 'level', level: 3.5, label: 'Open door', checkedAt: CHECKED }).tooltip).toContain('Dec 31, 2026')
  })

  it.each([
    [{ state: 'no_match', checkedAt: CHECKED }, 'Not found', 'Not found on Romance.io · Dec 31'],
    [{ state: 'no_level', checkedAt: CHECKED }, 'No level', 'No spice level on Romance.io · Dec 31'],
    [{ state: 'unchecked' }, 'Not checked', 'Not checked on Romance.io'],
  ] as [RomanceIoBookResult, string, string][])('says when there is no level: %o', (result, short, detail) => {
    const { line, tooltip } = shown(result)
    expect(line).toContain(short)
    expect(tooltip).toBe(detail)
  })

  it('shows nothing where Romance.io is off', () => {
    expect(shown(null).line).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { Permission } from '@bookorbit/types'

import { widgetAllowed } from '../useDashboardWidgets'

const holds = (granted: string[]) => (name: string) => granted.includes(name)

describe('widgetAllowed', () => {
  it('shows Out Tuesday only to readers who can request books', () => {
    expect(widgetAllowed('upcoming-releases', holds([Permission.BookRequestAccess]))).toBe(true)
    expect(widgetAllowed('upcoming-releases', holds([Permission.NewReleasesAccess]))).toBe(false)
  })

  it('leaves Out Tuesday out for a reader who hid Book Requests', () => {
    expect(widgetAllowed('upcoming-releases', holds([Permission.BookRequestAccess]), false)).toBe(false)
    expect(widgetAllowed('reading-streak', holds([]), false)).toBe(true)
  })
})

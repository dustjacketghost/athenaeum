import { describe, expect, it } from 'vitest'
import { SHOWN_NAME_KINDS, SHOWN_REMEMBERED_SECTIONS, hiddenSectionRedirect } from './fork-sections'

describe('fork sections of Name Cleanup', () => {
  it('leaves out what the Genres & Tags page looks after', () => {
    expect(SHOWN_NAME_KINDS).toEqual(['author', 'narrator', 'series', 'publisher', 'language'])
    expect(SHOWN_REMEMBERED_SECTIONS).toEqual(['merges', 'kept-apart'])
  })

  it('sends old links to a hidden list to the page that took it over', () => {
    for (const type of ['genre', 'tag', 'blocked-genres']) {
      expect(hiddenSectionRedirect({ type, q: 'fan' }, true)).toEqual({ name: 'settings-metadata-genres-and-tags' })
      expect(hiddenSectionRedirect({ type }, false)).toEqual({ name: 'tools-name-cleanup' })
    }
  })

  it('leaves every other link alone', () => {
    expect(hiddenSectionRedirect({}, true)).toBe(true)
    expect(hiddenSectionRedirect({ type: 'series', filter: 'same' }, true)).toBe(true)
  })
})

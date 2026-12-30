import { reactive, ref } from 'vue'
import { describe, expect, it } from 'vitest'
import { useFirstPublishedFill } from '../useFirstPublishedFill'

function setup(publishedYear: number | null, originalPublishedYear: number | null, locked = false) {
  const form = reactive({ publishedYear, originalPublishedYear })
  const held = ref(locked)
  const fill = useFirstPublishedFill(form, () => held.value)
  fill.start()
  return { form, fill }
}

function setYear({ form, fill }: ReturnType<typeof setup>, year: number | null) {
  form.publishedYear = year
  fill.follow()
}

describe('useFirstPublishedFill', () => {
  it('fills a blank year and keeps up while the editor is open', () => {
    const editor = setup(null, null)
    setYear(editor, 2023)
    expect(editor.form.originalPublishedYear).toBe(2023)
    expect(editor.fill.filled.value).toBe(true)
    setYear(editor, 2021)
    expect(editor.form.originalPublishedYear).toBe(2021)
    setYear(editor, null)
    expect(editor.form.originalPublishedYear).toBeNull()
  })

  it('leaves a saved year alone', () => {
    const editor = setup(2015, 2015)
    setYear(editor, 2023)
    expect(editor.form.originalPublishedYear).toBe(2015)
    expect(editor.fill.filled.value).toBe(false)
  })

  it('stops once a person sets or clears the year', () => {
    const editor = setup(null, null)
    setYear(editor, 2023)
    editor.fill.release()
    editor.form.originalPublishedYear = null
    setYear(editor, 2021)
    expect(editor.form.originalPublishedYear).toBeNull()
  })

  it('takes the year the source knows over the date, and keeps it', () => {
    const editor = setup(null, null)
    editor.form.publishedYear = 2023
    editor.fill.follow(2015)
    expect(editor.form.originalPublishedYear).toBe(2015)
    setYear(editor, 2024)
    expect(editor.form.originalPublishedYear).toBe(2015)
  })

  it('never writes to a locked field, and ignores a year still being typed', () => {
    const locked = setup(null, null, true)
    setYear(locked, 2023)
    expect(locked.form.originalPublishedYear).toBeNull()

    const typing = setup(null, null)
    setYear(typing, 202)
    expect(typing.form.originalPublishedYear).toBeNull()
  })
})

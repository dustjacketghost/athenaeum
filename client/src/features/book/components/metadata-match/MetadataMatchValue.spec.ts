import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { DiffField } from '../../composables/useMetadataDiff'
import { descriptionPlainText } from '../../lib/metadata-diff-fields'
import MetadataMatchValue from './MetadataMatchValue.vue'

function descriptionField(bookHtml: string, candidateHtml: string, kind: DiffField['kind']): DiffField {
  return {
    key: 'description',
    labelKey: 'book.detail.editMetadata.descriptionLabel',
    bookValue: descriptionPlainText(bookHtml),
    candidateDisplay: descriptionPlainText(candidateHtml),
    bookHtml,
    candidateHtml,
    bookList: null,
    candidateList: null,
    kind,
    hasDiff: kind !== 'same',
    isPicked: false,
    pickedFromActive: false,
    pickedCandidate: null,
    pickedProvider: null,
    pickedWords: null,
    isLocked: false,
    mergeable: false,
    otherValues: [],
  }
}

describe('MetadataMatchValue description formatting', () => {
  it('shows the bold and italics of an incoming description', () => {
    const field = descriptionField('A note: Protect her.', 'A note: <i>Protect her.</i> <b>Bold</b>', 'minor')
    const wrapper = mount(MetadataMatchValue, { props: { field, side: 'incoming', decision: 'keep' } })

    const html = wrapper.get('[data-testid="metadata-match-description-html"]')
    expect(html.find('i').text()).toBe('Protect her.')
    expect(html.find('b').text()).toBe('Bold')
  })

  it('drops unsafe markup from a description it shows formatted', () => {
    const field = descriptionField('', '<p>Safe <img src="x" onerror="alert(1)"><script>alert(1)</script><em>text</em></p>', 'fill')
    const wrapper = mount(MetadataMatchValue, { props: { field, side: 'incoming', decision: 'keep' } })

    const html = wrapper.get('[data-testid="metadata-match-description-html"]').html()
    expect(html).toContain('<em>text</em>')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<script')
  })

  it('keeps plain text descriptions as text', () => {
    const field = descriptionField('', 'First line.\nSecond line.', 'fill')
    const wrapper = mount(MetadataMatchValue, { props: { field, side: 'incoming', decision: 'keep' } })

    expect(wrapper.find('[data-testid="metadata-match-description-html"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('First line.')
  })

  it('keeps the word-by-word highlight when the words differ', () => {
    const field = descriptionField('<p>The old <i>quiet</i> story of a town.</p>', '<p>The new <i>quiet</i> story of a town.</p>', 'change')
    const wrapper = mount(MetadataMatchValue, { props: { field, side: 'incoming', decision: 'keep' } })

    expect(wrapper.find('[data-testid="metadata-match-description-html"]').exists()).toBe(false)
    expect(wrapper.find('ins').exists()).toBe(true)
  })
})

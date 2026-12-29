import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { currentCawpileEnabled } from '../../../lib/cawpile-card-score'
import { currentRatingScale } from '../../../lib/rating-scale'
import BookTableRatingCell from '../../table/BookTableRatingCell.vue'
import CawpileScoreStar from '../CawpileScoreStar.vue'

afterEach(() => {
  currentRatingScale.value = 'five'
  currentCawpileEnabled.value = false
})

describe('CawpileScoreStar', () => {
  it('reads as the bare score on the ten-point scale and out of 10 beside five-star ratings', () => {
    currentRatingScale.value = 'ten'
    expect(mount(CawpileScoreStar, { props: { score: 8.3, stars: 4 } }).text()).toBe('8.3')

    currentRatingScale.value = 'five'
    expect(mount(CawpileScoreStar, { props: { score: 8.3, stars: 4 } }).text()).toBe('8.3/10')
  })

  it('marks a book whose stars were changed by hand', () => {
    expect(
      mount(CawpileScoreStar, { props: { score: 8.3, stars: 4 } })
        .find('[data-cawpile-hand-dot]')
        .exists(),
    ).toBe(false)
    const changed = mount(CawpileScoreStar, { props: { score: 8.3, stars: 5 } })
    expect(changed.find('[data-cawpile-hand-dot]').exists()).toBe(true)
    expect(changed.attributes('aria-label')).toContain('stars changed by hand')
  })
})

describe('BookTableRatingCell', () => {
  it('shows the score of a scored book, and its stars while CAWPILE is off', () => {
    const props = { value: 4, cawpileScore: 8.3 }
    expect(mount(BookTableRatingCell, { props }).findComponent(CawpileScoreStar).exists()).toBe(false)

    currentCawpileEnabled.value = true
    expect(mount(BookTableRatingCell, { props }).getComponent(CawpileScoreStar).props()).toMatchObject({ score: 8.3, stars: 4 })
    expect(
      mount(BookTableRatingCell, { props: { value: 4 } })
        .findComponent(CawpileScoreStar)
        .exists(),
    ).toBe(false)
  })
})

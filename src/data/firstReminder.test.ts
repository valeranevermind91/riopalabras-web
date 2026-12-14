import { describe, expect, it } from 'vitest'
import { firstOfferTime, offerTimeChips, shownTime } from './firstReminder'

const at = (h: number, m: number) => new Date(2026, 11, 14, h, m)

describe('the time offered after the first lesson', () => {
  it('is the time of the lesson to the nearest half hour', () => {
    expect([at(9, 24), at(9, 14), at(9, 15), at(9, 44), at(9, 45), at(6, 45), at(7, 0), at(22, 44)].map(firstOfferTime)).toEqual(['09:30', '09:00', '09:30', '09:30', '10:00', '07:00', '07:00', '22:30'])
  })

  it('is the evening one when the rounded time is 23:00 or later, or before 7:00', () => {
    for (const [h, m] of [[22, 45], [22, 59], [23, 0], [23, 59], [0, 0], [2, 10], [6, 44]]) expect(firstOfferTime(at(h, m)), `${h}:${m}`).toBe('20:00')
  })

  it('stands among the usual times, in the order of the day, five in all', () => {
    expect(offerTimeChips('09:30')).toEqual(['09:30', '13:00', '18:00', '20:00', '21:00'])
    expect(offerTimeChips('20:00')).toEqual(['09:00', '13:00', '18:00', '20:00', '21:00'])
    expect(offerTimeChips('15:00')).toEqual(['13:00', '15:00', '18:00', '20:00', '21:00'])
  })

  it('is said without a leading zero', () => {
    expect(['09:30', '20:00', '00:00'].map(shownTime)).toEqual(['9:30', '20:00', '0:00'])
  })
})

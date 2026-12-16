import { describe, expect, it } from 'vitest'
import { KEYBOARD_MIN_PX, SHORT_VIEW_PX, keyboardInset, scrollDeltaToClear, scrollDeltaToFit, visibleHeight } from './useKeyboardInset'

describe('keyboardInset: what the on-screen keyboard covers', () => {
  it('is 0 without a visual viewport, and when the page is as tall as what can be seen', () => {
    expect(keyboardInset(800, null)).toBe(0)
    expect(keyboardInset(800, undefined)).toBe(0)
    expect(keyboardInset(800, { height: 800, offsetTop: 0, scale: 1 })).toBe(0)
  })

  it('is the difference between the page and what can be seen, when the keyboard is drawn over the page', () => {
    expect(keyboardInset(800, { height: 500, offsetTop: 0, scale: 1 })).toBe(300)
    // the visible part can also have slid down the page: what is covered is what is below it
    expect(keyboardInset(800, { height: 480, offsetTop: 40, scale: 1 })).toBe(280)
    expect(keyboardInset(667, { height: 347, offsetTop: 0 })).toBe(320) // a scale left out is 1
  })

  it('is 0 for a difference too small to be a keyboard (browser chrome), and for a zoomed page', () => {
    expect(KEYBOARD_MIN_PX).toBe(100)
    expect(keyboardInset(800, { height: 740, offsetTop: 0, scale: 1 })).toBe(0)
    expect(keyboardInset(800, { height: 701, offsetTop: 0, scale: 1 })).toBe(0)
    expect(keyboardInset(800, { height: 700, offsetTop: 0, scale: 1 })).toBe(100)
    expect(keyboardInset(800, { height: 400, offsetTop: 0, scale: 2 })).toBe(0) // pinch-zoomed in: a shorter visual viewport that is no keyboard
  })

  it('is never negative', () => {
    expect(keyboardInset(500, { height: 800, offsetTop: 0, scale: 1 })).toBe(0)
  })
})

describe('scrollDeltaToClear: how far to scroll for something to end above the keyboard', () => {
  it('is how far its bottom, with a margin, is below the last visible line', () => {
    expect(scrollDeltaToClear(700, 500)).toBe(212) // 700 + 12 - 500
    expect(scrollDeltaToClear(700, 500, 0)).toBe(200)
    expect(scrollDeltaToClear(500.4, 500, 0)).toBe(1) // never short by a fraction of a pixel
  })

  it('is 0 when it is already clear', () => {
    expect(scrollDeltaToClear(400, 500)).toBe(0)
    expect(scrollDeltaToClear(488, 500)).toBe(0) // exactly the margin
    expect(scrollDeltaToClear(489, 500)).toBe(1)
  })
})

describe('visibleHeight and the short view', () => {
  it('is the visual viewport when there is one, else the window', () => {
    expect(visibleHeight(640, { height: 350 })).toBe(350)
    expect(visibleHeight(640, null)).toBe(640)
    expect(visibleHeight(640, undefined)).toBe(640)
  })

  it('is short below 460 px: a 640 phone with the keyboard up (350) and a 740 one (420) are, with no keyboard (640, 740) they are not', () => {
    expect(SHORT_VIEW_PX).toBe(460)
    for (const height of [350, 420, 459]) expect(height < SHORT_VIEW_PX).toBe(true)
    for (const height of [460, 640, 740]) expect(height < SHORT_VIEW_PX).toBe(false)
  })
})

describe('scrollDeltaToFit: the buttons in view, without losing the top of the card or the field', () => {
  const view = { visibleTop: 0, visibleBottom: 350 }

  it('scrolls to bring the buttons above the bottom when the top of the card can stay in view', () => {
    // buttons end at 441 (needs 103 with the margin of 12), the card's top is at 200: there is room for all of it
    expect(scrollDeltaToFit({ ...view, dockBottom: 441, fieldBottom: 300, topTop: 200 })).toBe(103)
  })

  it('stops where the top of the card would leave the screen, when the field is in view by then (the buttons below it wait)', () => {
    // the buttons would need 103, the card's top is at 60 (room 60), the field already ends above the bottom at that point
    expect(scrollDeltaToFit({ ...view, dockBottom: 441, fieldBottom: 380, topTop: 60 })).toBe(60)
  })

  it('goes on past that only as far as the field needs: the field wins over the top of the card', () => {
    // the card's top is at 20, but the field ends at 420, 82 px (with the margin) below what can be seen
    expect(scrollDeltaToFit({ ...view, dockBottom: 560, fieldBottom: 420, topTop: 20 })).toBe(82)
  })

  it('does nothing when everything is already in view, and never scrolls up', () => {
    expect(scrollDeltaToFit({ ...view, dockBottom: 300, fieldBottom: 200, topTop: 40 })).toBe(0)
    expect(scrollDeltaToFit({ ...view, dockBottom: 300, fieldBottom: 200, topTop: -50 })).toBe(0) // the top is already above the screen: no room to give, none needed
  })

  it('is the old rule (the buttons in view) when there is no top to keep', () => {
    expect(scrollDeltaToFit({ ...view, dockBottom: 441, fieldBottom: 441, topTop: Number.POSITIVE_INFINITY })).toBe(103)
  })

  it('counts from where the visible part starts (a visual viewport that is scrolled down by the browser)', () => {
    expect(scrollDeltaToFit({ visibleTop: 100, visibleBottom: 450, dockBottom: 541, fieldBottom: 541, topTop: 300 })).toBe(103)
    expect(scrollDeltaToFit({ visibleTop: 100, visibleBottom: 450, dockBottom: 541, fieldBottom: 400, topTop: 130 })).toBe(30)
  })
})

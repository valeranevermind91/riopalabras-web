import { describe, expect, it } from 'vitest'
import { SLOP, classifyGesture, positionOfStep, stepFromKey, stepFromX } from './stepSlider'

describe('which gesture a touch is', () => {
  it('is undecided inside the slop, so a tap stays a tap', () => {
    expect(classifyGesture(0, 0)).toBe('undecided')
    expect(classifyGesture(SLOP - 1, SLOP - 1)).toBe('undecided')
    expect(classifyGesture(-(SLOP - 1), 3)).toBe('undecided')
  })

  it('is a drag only when clearly sideways: past the slop and more than twice as far across as up or down', () => {
    expect(classifyGesture(SLOP, 0)).toBe('horizontal')
    expect(classifyGesture(-30, 10)).toBe('horizontal')
    expect(classifyGesture(30, -14)).toBe('horizontal')
  })

  it('is a scroll for anything vertical or diagonal, so the page keeps its swipe', () => {
    expect(classifyGesture(0, SLOP)).toBe('vertical')
    expect(classifyGesture(2, -40)).toBe('vertical')
    expect(classifyGesture(30, 20)).toBe('vertical') // a diagonal: the page wins
    expect(classifyGesture(30, 15)).toBe('vertical') // exactly twice as far across is not "more than twice"
    expect(classifyGesture(30, 14)).toBe('horizontal')
    expect(classifyGesture(SLOP, SLOP)).toBe('vertical')
  })
})

describe('the step under a position', () => {
  it('snaps to the nearest of the evenly spread steps, ends included, and never leaves the track', () => {
    // a track from x = 100, 200 wide, five steps: stops at 100, 150, 200, 250, 300
    const at = (x: number) => stepFromX(x, 100, 200, 5)
    expect([100, 124, 126, 150, 174, 176, 200, 226, 250, 275, 300].map(at)).toEqual([0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 4])
    expect(at(-50)).toBe(0)
    expect(at(900)).toBe(4)
    expect(stepFromX(10, 0, 100, 3)).toBe(0)
    expect(stepFromX(50, 0, 100, 3)).toBe(1)
    expect(stepFromX(95, 0, 100, 3)).toBe(2)
    expect(stepFromX(5, 0, 0, 3)).toBe(0) // no width yet
  })

  it('puts each step at an even share of the track', () => {
    expect([0, 1, 2, 3, 4].map((s) => positionOfStep(s, 5))).toEqual([0, 0.25, 0.5, 0.75, 1])
    expect([0, 1, 2].map((s) => positionOfStep(s, 3))).toEqual([0, 0.5, 1])
  })
})

describe('the keys', () => {
  it('step by one with the arrows, go to the ends with Home and End, and stay inside', () => {
    expect(stepFromKey('ArrowRight', 2, 5)).toBe(3)
    expect(stepFromKey('ArrowUp', 2, 5)).toBe(3)
    expect(stepFromKey('ArrowLeft', 2, 5)).toBe(1)
    expect(stepFromKey('ArrowDown', 0, 5)).toBe(0)
    expect(stepFromKey('ArrowRight', 4, 5)).toBe(4)
    expect(stepFromKey('Home', 3, 5)).toBe(0)
    expect(stepFromKey('End', 1, 5)).toBe(4)
    expect(stepFromKey('a', 1, 5)).toBeNull()
  })
})

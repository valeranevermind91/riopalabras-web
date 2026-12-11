// The gesture rules of the step slider (components/StepSlider.tsx), as pure functions so they can be tested without a browser. In the Telegram web view the slider sits in a page that
// scrolls vertically, so it must never take a vertical swipe: a touch on it is a TAP (snap to the step under the finger) unless it moves clearly sideways, and only then is it a drag.

/** How far a finger may wander (px) before the touch is a gesture and not a tap. */
export const SLOP = 8

export type Gesture = 'undecided' | 'horizontal' | 'vertical'

/**
 * What a touch that has moved (dx, dy) from where it began is doing. Horizontal only when it has gone past the slop and is clearly sideways (more than twice as far across as up or
 * down); vertical as soon as it has gone past the slop and is not clearly sideways (a diagonal is a scroll: the page wins when in doubt); undecided while it is still inside the slop.
 */
export function classifyGesture(dx: number, dy: number): Gesture {
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  if (ax >= SLOP && ax > 2 * ay) return 'horizontal'
  if (ay >= SLOP || (ax >= SLOP && ax <= 2 * ay)) return 'vertical'
  return 'undecided'
}

/** The step (0..steps-1) nearest to a position `x` on a track that starts at `left` and is `width` wide, the steps spread evenly from end to end. */
export function stepFromX(x: number, left: number, width: number, steps: number): number {
  if (steps <= 1 || width <= 0) return 0
  const at = Math.round(((x - left) / width) * (steps - 1))
  return Math.max(0, Math.min(steps - 1, at))
}

/** Where a step sits along the track, 0 to 1. */
export const positionOfStep = (step: number, steps: number): number => (steps <= 1 ? 0 : step / (steps - 1))

/** The step a key moves to (arrows by one, Home and End to the ends), or null for a key that is not the slider's. */
export function stepFromKey(key: string, step: number, steps: number): number | null {
  const max = steps - 1
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return Math.max(0, step - 1)
    case 'ArrowRight':
    case 'ArrowUp':
      return Math.min(max, step + 1)
    case 'Home':
      return 0
    case 'End':
      return max
    default:
      return null
  }
}

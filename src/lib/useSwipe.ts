import { useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { LOCK_DISTANCE, decideRelease, dragOffset, planExit, velocityOf, type ExitPlan, type Sample } from './swipe'

interface SwipeOptions {
  /** A committed swipe left (finger moved left): the next card. The plan says how the released card should leave. */
  onNext: (plan: ExitPlan) => void
  /** A committed swipe right: the previous card. */
  onPrevious: (plan: ExitPlan) => void
  /** A press and release that never travelled: a tap on the area (the captured pointer keeps a click from reaching what is inside it). */
  onTap?: () => void
  canNext: boolean
  canPrevious: boolean
  enabled: boolean
}

const prefersReducedMotion = () => typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)

/**
 * Horizontal swipe on pointer events only (touch, pen and mouse); vertical scrolling is left to the browser.
 * `layerStyle` goes on the card layer that follows the finger (transform only). When a release commits, the
 * hook hands the caller an ExitPlan (start offset, destination, duration from the release velocity) and resets
 * its own layer at once (snapping, not springing): the caller keeps the released card on screen as a leaving copy and animates it away
 * while the next card arrives. Below the threshold the layer springs back.
 */
export function useSwipe({ onNext, onPrevious, onTap, canNext, canPrevious, enabled }: SwipeOptions) {
  const origin = useRef<{ x: number; y: number; width: number } | null>(null)
  const samples = useRef<Sample[]>([])
  // the finger has gone far enough to be a drag or a scroll: coming back to where it started does not make it a tap again
  const travelled = useRef(false)
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [spring, setSpring] = useState(true)

  /** Back to rest. A cancelled drag springs back; a committed one snaps, because the card that comes next must not inherit the drag offset. */
  const reset = (springBack: boolean) => {
    origin.current = null
    samples.current = []
    setDragging(false)
    setSpring(springBack)
    setOffset(0)
  }

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (!enabled || !e.isPrimary) return
    origin.current = { x: e.clientX, y: e.clientY, width: e.currentTarget.clientWidth }
    samples.current = [{ t: e.timeStamp, x: e.clientX }]
    travelled.current = e.button > 0 // a right or middle click is not a tap
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // The pointer already ended (very fast tap); the gesture just won't be captured.
    }
  }

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const start = origin.current
    if (!start) return
    samples.current.push({ t: e.timeStamp, x: e.clientX })
    if (samples.current.length > 12) samples.current.shift()
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.hypot(dx, dy) >= LOCK_DISTANCE) travelled.current = true
    if (Math.abs(dx) < LOCK_DISTANCE || Math.abs(dx) < Math.abs(dy)) return
    setDragging(true)
    setOffset(dragOffset(dx, canNext, canPrevious))
  }

  const onPointerUp = (e: PointerEvent<HTMLElement>) => {
    const start = origin.current
    if (!start) return
    samples.current.push({ t: e.timeStamp, x: e.clientX })
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    const velocity = velocityOf(samples.current)
    const decision = decideRelease({ dx, dy, velocity, canNext, canPrevious })
    reset(decision === 'cancel')
    if (decision === 'cancel') {
      if (!travelled.current && Math.hypot(dx, dy) < LOCK_DISTANCE) onTap?.()
      return
    }
    // The leaving copy starts exactly where the finger let go of the card.
    const plan = planExit({ dx: dragOffset(dx, canNext, canPrevious), velocity, width: start.width, reducedMotion: prefersReducedMotion() })
    if (decision === 'next') onNext(plan)
    else onPrevious(plan)
  }

  const layerStyle: CSSProperties = {
    transform: offset ? `translateX(${offset}px)` : undefined,
    // following the finger: no transition; letting go below the threshold: spring back
    transition: dragging || !spring ? 'none' : 'transform 240ms cubic-bezier(0.2, 0.8, 0.2, 1)',
  }

  return { handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: () => reset(true) }, layerStyle }
}

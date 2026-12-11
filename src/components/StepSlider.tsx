import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { SLOP, classifyGesture, positionOfStep, stepFromKey, stepFromX, type Gesture } from '../lib/stepSlider'
import { haptic } from '../lib/telegram'

interface StepSliderProps {
  /** The committed step, 0..steps-1. */
  value: number
  steps: number
  /** The step the slider rests on when it is "as usual" (drawn as the taller stop, and the fill runs from it to the thumb). */
  usual: number
  /** Called once per gesture, with the step it ended on (a tap, the end of a drag, a key); never while the finger is still moving. */
  onChange: (step: number) => void
  /** The accessible name, and the words for a step (read out as the value). */
  label: string
  valueText: (step: number) => string
  /** The look of the thumb at a step: `off` (the first step of a topic: crossed), `high` (the last: filled). Anything else is plain. */
  look?: (step: number) => 'off' | 'high' | 'plain'
}

/**
 * A slider that snaps to a few steps, made for a page that scrolls. A touch on it is a TAP unless it moves clearly sideways (lib/stepSlider.ts): a tap on the track or a stop puts the
 * thumb on the nearest step, and only a clearly horizontal move drags it; a vertical or diagonal move is left to the page, which scrolls as if the slider were not there (the track
 * says `touch-action: pan-y`, so the browser keeps the vertical pan and cancels the pointer when it takes it). While dragging the thumb follows the finger, snapping step by step with a
 * tick of haptics; the change is reported once, when the finger lifts. Arrow keys, Home and End work for the keyboard and screen readers (role slider).
 */
export function StepSlider({ value, steps, usual, onChange, label, valueText, look }: StepSliderProps) {
  const track = useRef<HTMLDivElement | null>(null)
  const touch = useRef<{ id: number; x: number; y: number; gesture: Gesture } | null>(null)
  const [preview, setPreview] = useState<number | null>(null)
  const shown = preview ?? value

  const stepAt = (clientX: number) => {
    const box = track.current?.getBoundingClientRect()
    return box ? stepFromX(clientX, box.left, box.width, steps) : shown
  }
  const move = (to: number) => {
    setPreview((now) => {
      if ((now ?? value) !== to) haptic('select')
      return to
    })
  }
  const finish = (to: number) => {
    setPreview(null)
    touch.current = null
    if (to !== value) onChange(to)
  }

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, gesture: 'undecided' }
  }
  const moved = (e: PointerEvent<HTMLDivElement>) => {
    const t = touch.current
    if (!t || t.id !== e.pointerId || t.gesture === 'vertical') return
    if (t.gesture === 'undecided') {
      t.gesture = classifyGesture(e.clientX - t.x, e.clientY - t.y)
      if (t.gesture === 'vertical') {
        // the page's: leave it, and show nothing of a drag
        touch.current = null
        setPreview(null)
        return
      }
      if (t.gesture === 'horizontal') e.currentTarget.setPointerCapture?.(e.pointerId)
    }
    if (t.gesture === 'horizontal') move(stepAt(e.clientX))
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const t = touch.current
    if (!t || t.id !== e.pointerId) return
    // still inside the slop: a tap, and the step under the finger is the answer; otherwise the drag ends where it stands
    const tap = t.gesture === 'undecided' && Math.abs(e.clientX - t.x) < SLOP && Math.abs(e.clientY - t.y) < SLOP
    const to = tap || t.gesture === 'horizontal' ? stepAt(e.clientX) : value
    if (tap && to !== value) haptic('select')
    finish(to)
  }
  const cancel = (e: PointerEvent<HTMLDivElement>) => {
    if (touch.current?.id === e.pointerId) {
      touch.current = null
      setPreview(null)
    }
  }
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const to = stepFromKey(e.key, value, steps)
    if (to === null) return
    e.preventDefault()
    if (to !== value) {
      haptic('select')
      onChange(to)
    }
  }

  const at = (s: number) => `${positionOfStep(s, steps) * 100}%`
  const from = Math.min(usual, shown)
  const to = Math.max(usual, shown)
  const kind = look?.(shown) ?? 'plain'
  return (
    <div
      className="step-slider"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={steps - 1}
      aria-valuenow={value}
      aria-valuetext={valueText(value)}
      onPointerDown={down}
      onPointerMove={moved}
      onPointerUp={up}
      onPointerCancel={cancel}
      onKeyDown={key}
      style={{ touchAction: 'pan-y' }} // the page keeps its vertical swipe; only a clearly horizontal move is the slider's (lib/stepSlider.ts)
    >
      <div className="step-track" ref={track}>
        <span className="step-rail" />
        {from !== to && <span className={`step-fill${shown < usual ? ' is-less' : ''}`} style={{ left: at(from), width: `${(positionOfStep(to, steps) - positionOfStep(from, steps)) * 100}%` }} />}
        {Array.from({ length: steps }, (_, s) => (
          <span key={s} className={`step-stop${s === usual ? ' is-usual' : ''}`} style={{ left: at(s) }} data-step={s} />
        ))}
        <span className={`step-thumb is-${kind}${shown === usual ? ' is-usual' : ''}${preview !== null ? ' is-dragging' : ''}`} style={{ left: at(shown) }}>
          {kind === 'off' && (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
              <path d="M7 7l10 10M17 7L7 17" />
            </svg>
          )}
          {kind === 'high' && (
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8z" />
            </svg>
          )}
        </span>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState, type RefObject } from 'react'
import { onTelegramViewportChange } from './telegram'

/** Below this the difference between the page and what can be seen is browser chrome or a zoom, not a keyboard (a phone keyboard is well over 200 px). */
export const KEYBOARD_MIN_PX = 100

/**
 * How much of the bottom of the page the on-screen keyboard covers, in CSS pixels. On some phones the keyboard is drawn over the page without shrinking
 * it: the layout viewport keeps its height, and only the visual viewport (what can be seen) gets shorter. That difference is the keyboard. A pinch-zoomed
 * page also has a shorter visual viewport, so a scale other than 1 is never read as a keyboard.
 */
export function keyboardInset(layoutHeight: number, viewport: { height: number; offsetTop: number; scale?: number } | null | undefined): number {
  if (!viewport) return 0
  if (viewport.scale !== undefined && Math.abs(viewport.scale - 1) > 0.01) return 0
  const covered = Math.round(layoutHeight - viewport.height - viewport.offsetTop)
  return covered >= KEYBOARD_MIN_PX ? covered : 0
}

/** A visible part of the page shorter than this is a squeezed one (a phone with its keyboard up, a phone on its side): a screen with a field lays itself out more tightly for it. */
export const SHORT_VIEW_PX = 460

/** The height of what can be seen: the visual viewport when there is one (it is what the keyboard shrinks on a phone that draws it over the page), else the window. */
export function visibleHeight(layoutHeight: number, viewport: { height: number } | null | undefined): number {
  return viewport ? viewport.height : layoutHeight
}

/** How far to scroll down so that something whose bottom is at `elementBottom` (a viewport coordinate) ends `margin` px above `visibleBottom`; 0 when it already is. */
export function scrollDeltaToClear(elementBottom: number, visibleBottom: number, margin = 12): number {
  return Math.max(0, Math.ceil(elementBottom + margin - visibleBottom))
}

/**
 * How far to scroll down for a form that ends with its buttons, when the part that can be seen may be too short for everything. The buttons' bottom is the
 * aim (`dockBottom`); but a question that is read from its sentence down must not lose the sentence to get there, so the scroll stops where the top of the
 * card (`topTop`, the card that holds the sentence) would leave the visible part, unless the answer field (`fieldBottom`) would then be hidden: the field wins over the top of the sentence, and
 * the sentence and its translation win over the buttons below the field (the keyboard's own "go" key sends the answer). All are viewport coordinates.
 */
export function scrollDeltaToFit({ dockBottom, fieldBottom, topTop, visibleTop, visibleBottom, margin = 12 }: { dockBottom: number; fieldBottom: number; topTop: number; visibleTop: number; visibleBottom: number; margin?: number }): number {
  const all = scrollDeltaToClear(dockBottom, visibleBottom, margin)
  const field = scrollDeltaToClear(fieldBottom, visibleBottom, margin)
  const room = Math.max(0, Math.floor(topTop - visibleTop)) // how far the page can go before the card's top is off the top of what can be seen
  return Math.min(all, Math.max(room, field))
}

/** Sets or clears data-short-view on <html> by what can be seen now. Whoever is about to measure the layout calls it first, so the measuring is of the layout that will stay. */
function applyShortView(): void {
  const short = visibleHeight(window.innerHeight, window.visualViewport) < SHORT_VIEW_PX
  const root = document.documentElement
  if (short) root.setAttribute('data-short-view', '')
  else root.removeAttribute('data-short-view')
}

/**
 * Keeps `--keyboard-inset` on the page (in px) equal to what the keyboard covers, and returns it; and keeps `data-short-view` on <html> while what can be seen
 * is shorter than SHORT_VIEW_PX, which is how a screen's CSS tightens up for the keyboard whichever way the phone makes room for it (draws it over the page, or
 * shrinks the page). A screen that has a field near the bottom pads itself by the inset (so the page can scroll up that far) and scrolls the field's controls into
 * the visible part. It measures again on every sign that the visible part changed: the visual viewport resizing or scrolling, the window resizing or turning,
 * Telegram's viewportChanged, and the focus moving in or out of a field (a keyboard that is on its way). Gone with the screen.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0)
  useEffect(() => {
    const viewport = window.visualViewport
    const root = document.documentElement
    const update = () => {
      const next = keyboardInset(window.innerHeight, viewport)
      root.style.setProperty('--keyboard-inset', `${next}px`)
      applyShortView()
      setInset(next)
    }
    update()
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', update)
    const offTelegram = onTelegramViewportChange(update)
    return () => {
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
      document.removeEventListener('focusin', update)
      document.removeEventListener('focusout', update)
      offTelegram()
      root.style.removeProperty('--keyboard-inset')
      root.removeAttribute('data-short-view')
    }
  }, [])
  return inset
}

interface KeepInViewParts {
  /** What is read first (the card that holds the sentence): its top is kept in view as long as the answer field can be too. */
  top?: RefObject<HTMLElement | null>
  /** The answer field: always kept in view. */
  field?: RefObject<HTMLElement | null>
}

/**
 * Keeps `ref`'s element in the part of the page that can be seen while the person is typing in it: with the keyboard drawn over the page (`inset` > 0), or with
 * the focus inside the element, which is what a page that shrinks for the keyboard has (no inset there: what can be seen is the whole page). It scrolls the
 * element's bottom to just above the bottom of what can be seen, when it is below it (see scrollDeltaToFit for what it will not give up to do that), and does it
 * again whenever that changes (the keyboard rising or its suggestion bar, a rotation) and whenever `settled` changes (a new question, an answer that made the
 * dock taller). It never scrolls on a scroll of the person's own: reading the top of the page while the keyboard is up is theirs to do. But when the keyboard goes
 * away (what can be seen gets taller by a keyboard's worth) it puts the page back where it was before it scrolled it, so the card is whole again, not left
 * with its top above the screen.
 */
export function useKeepInView(ref: RefObject<HTMLElement | null>, inset: number, settled: unknown, parts: KeepInViewParts = {}): void {
  const before = useRef<number | null>(null) // where the page was scrolled to before this hook moved it
  const lastHeight = useRef<number | null>(null)
  const { top, field } = parts
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const heightNow = () => visibleHeight(window.innerHeight, window.visualViewport)
    lastHeight.current ??= heightNow()
    const reveal = () => {
      applyShortView() // the tighter layout first (a child's listener runs before the screen's own): what is measured below is what will be there
      const height = heightNow()
      const grew = height - (lastHeight.current ?? height)
      lastHeight.current = height
      if (grew >= KEYBOARD_MIN_PX && before.current !== null) {
        // the keyboard went away: back to where the page was
        window.scrollTo({ top: before.current })
        before.current = null
        return
      }
      if (inset === 0 && !element.contains(document.activeElement)) return
      const visible = window.visualViewport
      const visibleTop = visible ? visible.offsetTop : 0
      const visibleBottom = visible ? visible.offsetTop + visible.height : window.innerHeight
      const dockBottom = element.getBoundingClientRect().bottom
      const delta = scrollDeltaToFit({
        dockBottom,
        fieldBottom: field?.current?.getBoundingClientRect().bottom ?? dockBottom,
        topTop: top?.current?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY,
        visibleTop,
        visibleBottom,
      })
      if (delta > 0) {
        before.current ??= window.scrollY
        window.scrollBy({ top: delta })
      }
    }
    reveal()
    const visible = window.visualViewport
    visible?.addEventListener('resize', reveal)
    window.addEventListener('resize', reveal)
    const offTelegram = onTelegramViewportChange(reveal)
    return () => {
      visible?.removeEventListener('resize', reveal)
      window.removeEventListener('resize', reveal)
      offTelegram()
    }
  }, [ref, inset, settled, top, field])
}

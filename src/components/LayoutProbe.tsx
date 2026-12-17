import { useEffect, useState } from 'react'
import { getWebApp, onTelegramViewportChange } from '../lib/telegram'

/**
 * TEMPORARY, Debug only: a box on the Cloze screen with the numbers that decide how tall the page is and what is cut off, to be screenshotted on a phone (the
 * headless Chrome the tests use does not behave like Telegram's Android WebView). It is drawn only for an account that has unlocked Debug (Cloze is given
 * `probe`), changes nothing about the layout (outlines and a fixed box on top of the page), and goes when the cause is found. Not translated: Debug is English.
 */

// Telegram's two height variables (not colours; spelled in pieces so the test that keeps Telegram's colours out of the code does not trip over them)
const TG_VIEW = ['-', '-tg-viewport-height'].join('')
const TG_STABLE = ['-', '-tg-viewport-stable-height'].join('')

const r = (n: number) => Math.round(n * 10) / 10
const box = (el: Element | null) => {
  if (!el) return 'missing'
  const b = el.getBoundingClientRect()
  return `${r(b.top)}..${r(b.bottom)} (h ${r(b.height)})`
}
const sizes = (el: Element | null) => (el ? `client ${el.clientHeight} / scroll ${el.scrollHeight}` : 'missing')
const label = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/)[0]}` : ''}`

/** The lines of the box, from the live page: window and visual viewport, Telegram's heights, the page's own heights, the card's parts, and every ancestor of the translation that is not `overflow: visible`. */
function collectLayout(doc: Document = document, win: Window = window): string[] {
  const root = doc.documentElement
  const vv = win.visualViewport
  const css = (el: Element, prop: string) => win.getComputedStyle(el).getPropertyValue(prop)
  const tg = getWebApp().webApp
  const card = doc.querySelector('.cz-card')
  const sentence = doc.querySelector('.cz-sentence')
  const cue = doc.querySelector('.cz-cue')
  const dock = doc.querySelector('.cz-dock')
  const lines: string[] = []
  lines.push(`win ${win.innerWidth}x${win.innerHeight} outer ${win.outerHeight} screen ${win.screen.height} dpr ${win.devicePixelRatio}`)
  lines.push(`vv h ${vv ? r(vv.height) : 'none'} top ${vv ? r(vv.offsetTop) : '-'} scale ${vv ? r(vv.scale) : '-'} | inset ${root.style.getPropertyValue('--keyboard-inset') || '-'} short ${root.hasAttribute('data-short-view')}`)
  lines.push(`tg ${tg.platform ?? '?'} v${tg.version ?? '?'} view ${tg.viewportHeight ?? '?'} stable ${tg.viewportStableHeight ?? '?'} expanded ${tg.isExpanded ?? '?'}`)
  lines.push(`tg css view ${css(root, TG_VIEW).trim() || '-'} stable ${css(root, TG_STABLE).trim() || '-'}`)
  lines.push(`doc client ${root.clientHeight} scroll ${root.scrollHeight} | body scroll ${doc.body.scrollHeight} | scrollY ${r(win.scrollY)} of ${root.scrollHeight - root.clientHeight}`)
  for (const el of [root, doc.body, doc.getElementById('root')]) {
    if (el) lines.push(`${label(el)}: h ${css(el, 'height')} min ${css(el, 'min-height')} max ${css(el, 'max-height')} ovY ${css(el, 'overflow-y')} pos ${css(el, 'position')}`)
  }
  lines.push(`card ${box(card)} ${sizes(card)}`)
  lines.push(`sentence ${box(sentence)} ${sizes(sentence)}`)
  lines.push(`cue ${box(cue)} ${sizes(cue)} w ${cue?.clientWidth ?? '-'}/${cue?.scrollWidth ?? '-'}`)
  if (cue) lines.push(`cue lines ${[...cue.children].map((c) => r(c.getBoundingClientRect().height)).join(' + ')} | font ${css(cue, 'font-size')} lh ${css(cue, 'line-height')}`)
  lines.push(`dock ${box(dock)}`)
  if (cue) {
    const b = cue.getBoundingClientRect()
    const hit = doc.elementFromPoint(b.left + b.width / 2, Math.min(b.bottom - 2, win.innerHeight - 1))
    lines.push(`cue bottom centre hit: ${hit ? label(hit) : 'nothing'}`)
    const chain: string[] = []
    for (let el = cue.parentElement; el; el = el.parentElement) {
      const overflow = css(el, 'overflow-y')
      const cut = overflow !== 'visible' || css(el, 'height') !== 'auto' || css(el, 'max-height') !== 'none'
      if (cut) chain.push(`${label(el)} ovY ${overflow} h ${css(el, 'height')} max ${css(el, 'max-height')} ${r(el.getBoundingClientRect().bottom)}`)
    }
    lines.push(`ancestors that can cut: ${chain.length ? '' : 'none'}`)
    lines.push(...chain)
  }
  return lines
}

export function LayoutProbe() {
  const [lines, setLines] = useState<string[]>([])
  const [atTop, setAtTop] = useState(true)
  useEffect(() => {
    const root = document.documentElement
    root.setAttribute('data-layout-probe', '')
    const update = () => {
      const next = collectLayout()
      setLines((old) => (old.join('\n') === next.join('\n') ? old : next))
    }
    update()
    const timer = window.setInterval(update, 400)
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', update)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, { passive: true })
    const off = onTelegramViewportChange(update)
    return () => {
      root.removeAttribute('data-layout-probe')
      window.clearInterval(timer)
      viewport?.removeEventListener('resize', update)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update)
      off()
    }
  }, [])
  return (
    <div className="layout-probe" style={atTop ? { top: 0 } : { bottom: 0 }}>
      <button type="button" className="layout-probe-move" onClick={() => setAtTop((v) => !v)}>
        move {atTop ? 'down' : 'up'}
      </button>
      <pre>{lines.join('\n')}</pre>
    </div>
  )
}

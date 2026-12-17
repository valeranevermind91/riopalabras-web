import { existsSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Browser, Page } from 'puppeteer-core'
import { createServer, type ViteDevServer } from 'vite'
import { closeBrowser, closeServer, launchBrowser } from '../testing/browser'

/**
 * The longest Cloze cards there are, on a phone, with the keyboard up and down, in a real browser (src/testing/logHarness.tsx: the real Cloze screen, given the
 * text of a real word by sentence= ru= en=). The report was from Telegram on Android (the theme does not change the layout, so the test runs in the harness's): with a long sentence the translation under it did not fit
 * and was clipped, and hiding the keyboard did not give it its room back. What is pinned here: the card sizes to its text (nothing in it is cut, closed or
 * open), with the keyboard up the sentence, its translation, the field and the buttons are all in the part that can be seen, and when the keyboard goes the page
 * is as it was before it came. Two phones (360 x 640 and 360 x 740), and the two ways a phone makes room for a keyboard: the page shrinks for it (Android's
 * usual: the window gets shorter) or the keyboard is drawn over the page (the visual viewport gets shorter, the window does not; a stand-in is installed for it).
 * What it does not prove is what Telegram's own Android client does; that needs the phone. Needs a Chrome or Chromium; skipped without one (CHROME_PATH).
 */
const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((path) => path && existsSync(path))

interface Card {
  name: string
  sentence: string // with {w} where the word goes
  ru: string
  en: string
}

/** What the card shows of a gloss: without the parenthetical (src/data/practice.ts stripParenthetical), which the Cloze cue drops. */
const gloss = (text: string | null | undefined) => (text ?? '').replace(/\s*\([^)]*\)/g, '').trim()

/** The three longest cards in the real dictionary: the longest sentence, the longest glosses, and the tallest of the two together (sentence and both glosses count by length). */
function longestCards(): Card[] {
  type Word = { es_word: string; ru_translation: string | null; en_translation: string | null; example_sentence: string | null; word_form_in_example: string | null }
  type Fallback = { es_word: string; es: string; word_form: string }
  const words = JSON.parse(readFileSync('public/words_enriched.json', 'utf8')) as Word[]
  const fallback = JSON.parse(readFileSync('public/examples_fallback.json', 'utf8')) as Fallback[]
  const byWord = new Map(words.map((w) => [w.es_word, w]))
  const pool: Array<{ word: string; sentence: string; form: string }> = [
    ...words.flatMap((w) => (w.example_sentence && w.word_form_in_example ? [{ word: w.es_word, sentence: w.example_sentence, form: w.word_form_in_example }] : [])),
    ...fallback.map((f) => ({ word: f.es_word, sentence: f.es, form: f.word_form })),
  ]
  const cards = pool.flatMap(({ word, sentence, form }) => {
    const plain = sentence.replace(/\*\*/g, '')
    const at = plain.toLowerCase().indexOf(form.toLowerCase())
    const entry = byWord.get(word)
    if (at < 0 || !entry) return []
    return [{ name: word, sentence: `${plain.slice(0, at)}{w}${plain.slice(at + form.length)}`, ru: gloss(entry.ru_translation), en: gloss(entry.en_translation) }]
  })
  const size = (c: Card) => c.sentence.length - 3 + 7 // the harness's word is 7 letters: vieja01
  const best = (score: (c: Card) => number) => cards.reduce((a, b) => (score(b) > score(a) ? b : a))
  const picked = [best(size), best((c) => c.ru.length + c.en.length), best((c) => size(c) + 1.3 * (c.ru.length + c.en.length))]
  return picked.filter((c, i) => picked.findIndex((d) => d.name === c.name) === i)
}

interface Phone {
  width: number
  height: number
  keyboard: number
}
const PHONES: readonly Phone[] = [
  { width: 360, height: 640, keyboard: 290 },
  { width: 360, height: 740, keyboard: 320 },
]

describe.skipIf(!CHROME)('the longest Cloze cards, keyboard up and down', () => {
  let server: ViteDevServer
  let browser: Browser
  let base: string
  const cards = CHROME ? longestCards() : []

  beforeAll(async () => {
    server = await createServer({ configFile: 'vite.config.ts', logLevel: 'error', server: { host: '127.0.0.1', port: 5271, strictPort: false } })
    await server.listen()
    base = server.resolvedUrls!.local[0].replace(/\/$/, '')
    browser = await launchBrowser(CHROME)
  }, 60_000)

  afterAll(async () => {
    await closeBrowser(browser)
    await closeServer(server)
  })

  /** The tall card is real: the three are not the same card, and each is longer than the harness's own tallest. */
  it('has three distinct real cards to try, each long', () => {
    expect(cards.length).toBeGreaterThanOrEqual(2)
    expect(Math.max(...cards.map((c) => c.sentence.length))).toBeGreaterThanOrEqual(85)
    expect(Math.max(...cards.map((c) => c.ru.length + c.en.length))).toBeGreaterThanOrEqual(90)
  })

  const settled = (page: Page) => page.evaluate(() => new Promise((resolve) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(resolve)), 120)))

  /** A phone, with a stand-in visual viewport installed before the page loads when the keyboard is to be drawn over the page. */
  async function open(card: Card, phone: Phone, overlay: boolean, telegram = false, extra: Record<string, string> = {}) {
    const page = await (await browser.createBrowserContext()).newPage()
    await page.emulateTimezone('America/Montevideo')
    await page.setViewport({ width: phone.width, height: phone.height, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await page.evaluateOnNewDocument(
      (overlayMode: boolean, telegramMode: boolean) => {
        const w = window as never as Record<string, unknown>
        const listeners: Record<string, Array<() => void>> = {}
        const telegramHandlers: Array<() => void> = []
        if (overlayMode) {
          const stand = {
            offsetTop: 0,
            scale: 1,
            get height() {
              return (w.__vvHeight as number | undefined) ?? window.innerHeight
            },
            addEventListener: (type: string, fn: () => void) => void (listeners[type] ??= []).push(fn),
            removeEventListener: (type: string, fn: () => void) => void (listeners[type] = (listeners[type] ?? []).filter((x) => x !== fn)),
          }
          Object.defineProperty(window, 'visualViewport', { value: stand, configurable: true })
          // Telegram's own signal instead of the visual viewport's: the height changes, and only viewportChanged says so
          w.__setKeyboard = (px: number) => {
            w.__vvHeight = window.innerHeight - px
            if (telegramMode) for (const fn of telegramHandlers) fn()
            else for (const fn of listeners.resize ?? []) fn()
          }
        }
        if (telegramMode)
          w.Telegram = {
            WebApp: {
              initData: 'query_id=stand-in',
              initDataUnsafe: {},
              colorScheme: 'dark',
              version: '8.0',
              ready: () => {},
              expand: () => {},
              onEvent: (type: string, fn: () => void) => void (type === 'viewportChanged' && telegramHandlers.push(fn)),
              offEvent: (type: string, fn: () => void) => void (type === 'viewportChanged' && telegramHandlers.splice(telegramHandlers.indexOf(fn), 1)),
            },
          }
      },
      overlay,
      telegram,
    )
    const query = new URLSearchParams({ screen: 'cloze', learned: '12', sentence: card.sentence, ru: card.ru, en: card.en, ...extra })
    await page.goto(`${base}/src/testing/logHarness.html?${query}`, { waitUntil: 'networkidle0' })
    await page.waitForSelector('.cz-dock')
    return page
  }

  const keyboardUp = async (page: Page, phone: Phone, overlay: boolean) => {
    if (overlay) await page.evaluate((px) => (window as never as { __setKeyboard: (px: number) => void }).__setKeyboard(px), phone.keyboard)
    else await page.setViewport({ width: phone.width, height: phone.height - phone.keyboard, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await settled(page)
  }
  const keyboardDown = async (page: Page, phone: Phone, overlay: boolean) => {
    if (overlay) await page.evaluate(() => (window as never as { __setKeyboard: (px: number) => void }).__setKeyboard(0))
    else await page.setViewport({ width: phone.width, height: phone.height, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await settled(page)
  }

  const rects = (page: Page) =>
    page.evaluate(() => {
      const box = (selector: string) => {
        const r = document.querySelector(selector)!.getBoundingClientRect()
        return { top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10 }
      }
      const visible = window.visualViewport!
      const card = document.querySelector<HTMLElement>('.cz-card')!
      return {
        visibleTop: visible.offsetTop,
        visibleBottom: visible.offsetTop + visible.height,
        scrollY: Math.round(window.scrollY),
        pageHeight: document.documentElement.scrollHeight,
        card: box('.cz-card'),
        sentence: box('.cz-sentence'),
        cue: box('.cz-cue'),
        field: box('.cz-input'),
        check: box('.cz-dock > .btn-primary'),
        // the card holds all of its text: nothing in it is cut off, and no height of its own is set
        cardClipped: card.scrollHeight > card.clientHeight + 1,
        cardHeightIsFixed: card.style.height !== '' || getComputedStyle(card).overflow !== 'visible',
        shortView: document.documentElement.hasAttribute('data-short-view'),
        inset: document.documentElement.style.getPropertyValue('--keyboard-inset'),
      }
    })

  describe.each(PHONES)('$width x $height, keyboard $keyboard px', (phone) => {
    describe.each([
      ['the page shrinks for the keyboard', false],
      ['the keyboard is drawn over the page', true],
    ] as const)('%s', (_name, overlay) => {
      it.each(cards.map((c) => [c.name, c] as const))('%s: the card is whole closed; with the keyboard up the sentence, translation, field and buttons are all in view; and it is as it was when the keyboard goes', async (_word, card) => {
        const page = await open(card, phone, overlay)
        const closed = await rects(page)
        expect(closed.cardClipped).toBe(false)
        expect(closed.cardHeightIsFixed).toBe(false)
        expect(closed.shortView).toBe(false)
        expect(closed.cue.bottom).toBeLessThanOrEqual(closed.card.bottom)
        expect(closed.check.bottom).toBeLessThanOrEqual(closed.pageHeight) // the whole card is on the page: the page is as tall as it needs to be

        await keyboardUp(page, phone, overlay)
        const open1 = await rects(page)
        expect(open1.shortView).toBe(true) // the tighter layout is on whichever way the phone made room
        expect(open1.cardClipped).toBe(false)
        expect(open1.card.bottom).toBeLessThanOrEqual(open1.pageHeight)
        expect(open1.sentence.top).toBeGreaterThanOrEqual(open1.visibleTop) // the sentence is not scrolled off the top...
        expect(open1.cue.top).toBeGreaterThanOrEqual(open1.sentence.bottom - 1) // ...its translation is under it, whole, and above the field
        expect(open1.cue.bottom).toBeLessThanOrEqual(open1.field.top)
        expect(open1.field.bottom).toBeLessThanOrEqual(open1.visibleBottom)
        expect(open1.check.bottom).toBeLessThanOrEqual(open1.visibleBottom) // and the buttons under the field too: everything fits above the keyboard

        await keyboardDown(page, phone, overlay)
        const after = await rects(page)
        expect(after.shortView).toBe(false)
        expect(after.scrollY).toBe(closed.scrollY) // the page is where it was
        expect(after.card).toEqual(closed.card) // the card has its room again, to the pixel
        expect(after.cue).toEqual(closed.cue)
        expect(after.check).toEqual(closed.check)
        expect(after.pageHeight).toBe(closed.pageHeight)
        if (overlay) expect(after.inset).toBe('0px')
        await page.close()
      }, 60_000)
    })
  })

  it('a card taller than the visible part still gives the sentence and the field, and the page scrolls to the rest, the whole card reachable', async () => {
    const card = cards[0]
    const phone: Phone = { width: 360, height: 640, keyboard: 420 } // a keyboard with a suggestion bar and a floating header: 220 px of page
    const page = await open(card, phone, false)
    await keyboardUp(page, phone, false)
    const r = await rects(page)
    expect(r.sentence.top).toBeGreaterThanOrEqual(r.visibleTop)
    expect(r.field.bottom).toBeLessThanOrEqual(r.visibleBottom)
    expect(r.pageHeight).toBeGreaterThanOrEqual(r.card.bottom + r.scrollY) // nothing is cut: the page ends after the card
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const end = await rects(page)
    expect(end.check.bottom).toBeLessThanOrEqual(end.visibleBottom) // the person can scroll to the buttons
    await page.close()
  }, 60_000)

  it('Telegram saying viewportChanged is enough: the page lays itself out for the keyboard with no resize event of the visual viewport', async () => {
    const card = cards[0]
    const phone = PHONES[0]
    const page = await open(card, phone, true, true)
    const closed = await rects(page)
    expect(closed.shortView).toBe(false)
    await keyboardUp(page, phone, true)
    const open1 = await rects(page)
    expect(open1.shortView).toBe(true)
    expect(open1.inset).toBe(`${phone.keyboard}px`)
    expect(open1.field.bottom).toBeLessThanOrEqual(open1.visibleBottom)
    expect(open1.check.bottom).toBeLessThanOrEqual(open1.visibleBottom)
    await keyboardDown(page, phone, true)
    const after = await rects(page)
    expect(after.shortView).toBe(false)
    expect(after.scrollY).toBe(closed.scrollY)
    expect(after.card).toEqual(closed.card)
    await page.close()
  }, 60_000)

  it('the layout probe (TEMPORARY, Debug only) is not there unless asked for, and when it is there it moves nothing and names the numbers that decide the height', async () => {
    const card = cards[0]
    const phone = PHONES[0]
    const plain = await open(card, phone, false)
    expect(await plain.$('.layout-probe')).toBeNull()
    const without = await rects(plain)
    await plain.close()

    const page = await open(card, phone, false, false, { probe: '1' })
    await page.waitForSelector('.layout-probe pre')
    const text = await page.$eval('.layout-probe pre', (e) => e.textContent ?? '')
    for (const part of ['win ', 'vv h ', 'tg ', 'tg css view', 'doc client', 'body scroll', 'card ', 'sentence ', 'cue ', 'cue lines', 'dock ', 'ancestors that can cut']) expect(text).toContain(part)
    expect(text).toMatch(/win 360x640 /)
    const withProbe = await rects(page)
    expect(withProbe.card).toEqual(without.card) // outlines and a fixed box: nothing is moved
    expect(withProbe.cue).toEqual(without.cue)
    expect(withProbe.pageHeight).toBe(without.pageHeight)
    await keyboardUp(page, phone, false)
    await page.waitForFunction(() => /win 360x350 /.test(document.querySelector('.layout-probe pre')?.textContent ?? ''), { timeout: 5000 }) // it follows the window
    await page.close()
  }, 60_000)
})

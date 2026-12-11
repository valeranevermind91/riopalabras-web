import { existsSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Browser, Page } from 'puppeteer-core'
import { createServer, type ViteDevServer } from 'vite'
import { closeBrowser, closeServer, launchBrowser } from '../testing/browser'

/**
 * Topic sets in a real browser at 320 and 360px (src/testing/topicsHarness.tsx: the real screens over the real dictionary and public/topics.json, a write queue that records what it is given):
 * the mixer (sliders: tap, drag, a vertical swipe), one topic with its words and its phrases, adding one at a time and all at once through the confirmation, and Back (which first closes the sheet).
 * Needs a Chrome or Chromium; skipped without one (CHROME_PATH).
 */
const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && existsSync(p))

interface Sent {
  favorites: { esWord: string; favorite: boolean }[]
  settings: Record<string, unknown>[]
  words: { kind: string; row?: { es_word: string; pos: string; word_form_in_example: string | null; region: string | null } }[]
}
const sent = (page: Page) => page.evaluate(() => (window as never as { __sent: Sent }).__sent)

describe.skipIf(!CHROME)('topic sets', () => {
  let server: ViteDevServer
  let browser: Browser
  let base: string

  beforeAll(async () => {
    server = await createServer({ configFile: 'vite.config.ts', logLevel: 'error', server: { host: '127.0.0.1', port: 5288, strictPort: false } })
    await server.listen()
    base = server.resolvedUrls!.local[0].replace(/\/$/, '')
    browser = await launchBrowser(CHROME)
  }, 60_000)

  afterAll(async () => {
    await closeBrowser(browser)
    await closeServer(server)
  })

  async function open(query: string, width: number, height = 800): Promise<Page> {
    const tab = await (await browser.createBrowserContext()).newPage()
    await tab.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    await tab.setViewport({ width, height, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await tab.goto(`${base}/src/testing/topicsHarness.html?${query}`, { waitUntil: 'networkidle0' })
    await tab.waitForFunction(() => (window as never as { __ready?: boolean }).__ready === true)
    await tab.waitForSelector('.mixer-row, .topic-item, .topics-note')
    await tab.evaluate(() => document.fonts.ready)
    return tab
  }
  const text = (page: Page, selector: string) => page.$eval(selector, (e) => e.textContent ?? '')
  const click = async (page: Page, selector: string) => {
    await page.click(selector)
  }
  const clickByText = async (page: Page, selector: string, label: string) => {
    const handle = await page.evaluateHandle((sel, l) => Array.from(document.querySelectorAll(sel)).find((e) => (e.textContent ?? '').includes(l)) ?? null, selector, label)
    const el = handle.asElement()
    if (!el) throw new Error(`no ${selector} with "${label}"`)
    await (el as never as { click: () => Promise<void> }).click()
  }

  for (const width of [320, 360]) {
    it(`the mixer at ${width}px, in both languages: eleven topic sliders and the phrase slider, every name and state inside its card, nothing scrolls sideways`, async () => {
      for (const lang of ['en', 'ru']) {
        const page = await open(`lang=${lang}`, width)
        expect(await page.$$eval('.mixer-row', (els) => els.length)).toBe(11)
        expect(await page.$$eval('[role="slider"]', (els) => els.length)).toBe(12)
        const over = await page.$$eval('.mixer-card', (els) => els.filter((e) => Array.from(e.querySelectorAll('*')).some((c) => c.getBoundingClientRect().right > e.getBoundingClientRect().right + 1 || c.getBoundingClientRect().left < e.getBoundingClientRect().left - 1)).length)
        expect(over, lang).toBe(0)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        // every slider is a touch target of at least 44px, and the page keeps the vertical swipe
        const sliders = await page.$$eval('.step-slider', (els) => els.map((e) => ({ h: e.getBoundingClientRect().height, ta: getComputedStyle(e).touchAction })))
        for (const sl of sliders) {
          expect(sl.h).toBeGreaterThanOrEqual(44)
          expect(sl.ta).toBe('pan-y')
        }
        await page.close()
      }
    }, 60_000)

    it(`a topic at ${width}px: a phrase's whole text shows (it wraps, it is not cut), and nothing scrolls sideways`, async () => {
      const page = await open('lang=ru&topic=cafe', width)
      await clickByText(page, '.segment', 'Фразы')
      await page.waitForSelector('.topic-item')
      const cut = await page.$$eval('.topic-item .word-row-head', (els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).length)
      expect(cut).toBe(0)
      const outside = await page.$$eval('.topic-item', (els) => els.filter((e) => Array.from(e.querySelectorAll('*')).some((c) => c.getBoundingClientRect().right > window.innerWidth + 1)).length)
      expect(outside).toBe(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      await page.close()
    }, 60_000)
  }

  it('opening a topic shows where its words stand, and Back returns to the mixer', async () => {
    const page = await open('', 360)
    await clickByText(page, '.mixer-name', 'Supermarket')
    await page.waitForSelector('.topic-chip')
    expect(await page.$$eval('.topic-chip', (els) => els.map((e) => e.textContent))).toEqual(['1 learned', '1 learning', '1 queued', '37 new'])
    expect(await page.$$eval('.topic-state', (els) => els.map((e) => e.textContent))).toEqual(['Learned', 'Learning', 'Queued'])
    expect(await text(page, '.topic-add-all')).toBe('Add all new (37)')
    await clickByText(page, '.back-link', 'Back')
    await page.waitForSelector('.mixer-row')
    expect(await page.$$eval('.mixer-row', (els) => els.length)).toBe(11)
    await page.close()
  }, 60_000)

  describe('the sliders', () => {
    const value = (page: Page, index: number) => page.$$eval('[role="slider"]', (els, i) => Number(els[i].getAttribute('aria-valuenow')), index)
    const center = (page: Page, index: number) =>
      page.$$eval('.step-slider', (els, i) => {
        const r = els[i].getBoundingClientRect()
        return { x: r.left, y: r.top + r.height / 2, w: r.width }
      }, index)
    const stopX = async (page: Page, index: number, step: number, steps: number) => {
      const c = await center(page, index)
      return c.x + 20 + ((c.w - 40) * step) / (steps - 1)
    }

    const mixWrites = async (page: Page) => (await sent(page)).settings.filter((p) => 'topic_mix' in p).length

    it('a tap on the track or a tick puts the thumb on that step, and writes the setting once', async () => {
      const page = await open('', 360)
      // slider 0 is the phrases (3 stops), 1.. are the topics (5 stops)
      expect(await value(page, 1)).toBe(2)
      await page.touchscreen.tap(await stopX(page, 1, 4, 5), (await center(page, 1)).y)
      await page.waitForFunction(() => document.querySelectorAll('[role="slider"]')[1].getAttribute('aria-valuenow') === '4')
      expect(await mixWrites(page)).toBe(1) // (opening the mixer also marks its card on Home as seen: that write is not counted)
      await page.touchscreen.tap(await stopX(page, 1, 0, 5) + 3, (await center(page, 1)).y)
      await page.waitForFunction(() => document.querySelectorAll('[role="slider"]')[1].getAttribute('aria-valuenow') === '0')
      expect(await page.$$eval('.mixer-row.is-off', (els) => els.length)).toBe(1)
      await page.tap('.mixer-reset')
      await page.waitForFunction(() => document.querySelectorAll('[role="slider"]')[1].getAttribute('aria-valuenow') === '2')
      await page.close()
    }, 60_000)

    it('a clearly horizontal drag moves the thumb with the finger and settles on the nearest step', async () => {
      const page = await open('', 360)
      const y = (await center(page, 2)).y
      const from = await stopX(page, 2, 2, 5)
      const to = await stopX(page, 2, 3, 5) + 6
      await page.touchscreen.touchStart(from, y)
      for (let i = 1; i <= 8; i++) await page.touchscreen.touchMove(from + ((to - from) * i) / 8, y + (i % 2))
      await page.touchscreen.touchEnd()
      await page.waitForFunction(() => document.querySelectorAll('[role="slider"]')[2].getAttribute('aria-valuenow') === '3')
      await page.close()
    }, 60_000)

    it('a vertical swipe that starts on a slider scrolls the page and does not move the slider', async () => {
      const page = await open('', 360, 500)
      const before = await value(page, 3)
      const c = await center(page, 3)
      await page.touchscreen.touchStart(c.x + c.w / 2, c.y)
      for (let i = 1; i <= 8; i++) await page.touchscreen.touchMove(c.x + c.w / 2 + i, c.y - i * 18)
      await page.touchscreen.touchEnd()
      await new Promise((r) => setTimeout(r, 200))
      expect(await value(page, 3)).toBe(before)
      expect(await mixWrites(page)).toBe(0) // (a synthesized touch does not pan the page itself; what is checked is that the slider let go of it)
      await page.close()
    }, 60_000)

    it('the arrow keys, Home and End move a focused slider', async () => {
      const page = await open('', 360)
      await page.focus('.mixer-row .step-slider')
      await page.keyboard.press('ArrowRight')
      await page.waitForFunction(() => document.querySelectorAll('[role="slider"]')[1].getAttribute('aria-valuenow') === '3')
      await page.keyboard.press('End')
      await page.waitForFunction(() => document.querySelectorAll('[role="slider"]')[1].getAttribute('aria-valuenow') === '4')
      await page.keyboard.press('Home')
      await page.waitForFunction(() => document.querySelectorAll('[role="slider"]')[1].getAttribute('aria-valuenow') === '0')
      await page.close()
    }, 60_000)
  })

  it('adding one word stars it and says so: the star is sent, the row is in the queue, the counts move, and the snackbar opens Learn', async () => {
    const page = await open('topic=supermarket', 360)
    const word = await page.$eval('.topic-add', (e) => e.getAttribute('aria-label') ?? '')
    await click(page, '.topic-add')
    await page.waitForSelector('.snackbar')
    const s = await sent(page)
    expect(s.favorites).toHaveLength(1)
    expect(s.favorites[0].favorite).toBe(true)
    expect(word).toContain(s.favorites[0].esWord)
    expect(await page.$$eval('.topic-chip', (els) => els.map((e) => e.textContent))).toContain('2 queued')
    expect(await text(page, '.topic-add-all')).toBe('Add all new (36)')
    await clickByText(page, '.snackbar button', 'Open Learn')
    await page.waitForSelector('#learn-opened')
    await page.close()
  }, 60_000)

  it('"Add all new" asks first: Cancel and Back close the sheet and add nothing; Add stars every new word, once, and the button turns off', async () => {
    const page = await open('topic=supermarket', 360)
    await click(page, '.topic-add-all')
    await page.waitForSelector('.sheet')
    expect(await text(page, '.sheet h2')).toBe('Add 37 words?')
    expect(await text(page, '.sheet p')).toMatch(/10 new words a day, up to 7 of them .* take about 6 days/)
    await clickByText(page, '.sheet button', 'Cancel')
    await page.waitForSelector('.sheet', { hidden: true })
    expect((await sent(page)).favorites).toHaveLength(0)

    await click(page, '.topic-add-all')
    await page.waitForSelector('.sheet')
    expect(await page.evaluate(() => (window as never as { __pressBack: () => string }).__pressBack())).toBe('closed-sheet')
    await page.waitForSelector('.sheet', { hidden: true })
    expect(await page.evaluate(() => (window as never as { __pressBack: () => string }).__pressBack())).toBe('left')
    expect((await sent(page)).favorites).toHaveLength(0)

    await click(page, '.topic-add-all')
    await page.waitForSelector('.sheet')
    await clickByText(page, '.sheet button', 'Add')
    await page.waitForSelector('.sheet', { hidden: true })
    const s = await sent(page)
    expect(s.favorites).toHaveLength(37)
    expect(new Set(s.favorites.map((f) => f.esWord)).size).toBe(37)
    expect(await text(page, '.topic-add-all')).toBe('Everything here is added')
    expect(await page.$eval('.topic-add-all', (e) => (e as HTMLButtonElement).disabled)).toBe(true)
    expect(await page.$$eval('.topic-chip', (els) => els.map((e) => e.textContent))).toEqual(['1 learned', '1 learning', '38 queued'])
    await page.close()
  }, 60_000)

  it('a phrase is saved as the person\'s own word with its kind, the form in its example and its region, and starred; "Add all" saves the rest, each once', async () => {
    const page = await open('topic=supermarket', 360)
    await clickByText(page, '.segment', 'Phrases')
    await page.waitForSelector('.topic-item')
    await click(page, '.topic-add')
    await page.waitForSelector('.snackbar')
    let s = await sent(page)
    expect(s.words).toHaveLength(1)
    expect(s.words[0].row).toMatchObject({ es_word: '¿Cuánto sale?', pos: 'expression', word_form_in_example: 'Cuánto sale', region: null })
    expect(s.favorites).toEqual([{ esWord: '¿Cuánto sale?', favorite: true }])
    expect(await page.$$eval('.topic-state', (els) => els.map((e) => e.textContent))).toEqual(['Queued'])

    await click(page, '.topic-add-all')
    await page.waitForSelector('.sheet')
    expect(await text(page, '.sheet h2')).toBe('Add 15 phrases?')
    await clickByText(page, '.sheet button', 'Add')
    await page.waitForSelector('.sheet', { hidden: true })
    s = await sent(page)
    expect(s.words).toHaveLength(16)
    expect(new Set(s.words.map((w) => w.row!.es_word)).size).toBe(16)
    expect(s.favorites).toHaveLength(16)
    expect(await text(page, '.topic-add-all')).toBe('Everything here is added')
    await page.close()
  }, 60_000)
})

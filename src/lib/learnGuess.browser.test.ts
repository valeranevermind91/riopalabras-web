import { existsSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Browser, Page } from 'puppeteer-core'
import { createServer, type ViteDevServer } from 'vite'
import { closeBrowser, closeServer, launchBrowser } from '../testing/browser'

/**
 * "Guess the translation first" in a real browser (src/testing/logHarness.tsx with guess=1: the real Learn screen, every write recorded in window.__sent): a card shows the Spanish
 * only until it is tapped, cannot be left forwards before that, and its word is not counted before that. A drag is not a tap. Needs a Chrome or Chromium; skipped without one (CHROME_PATH).
 */
const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((path) => path && existsSync(path))

describe.skipIf(!CHROME)('Learn, guess the translation first, in a browser', () => {
  let server: ViteDevServer
  let browser: Browser
  let base: string

  beforeAll(async () => {
    server = await createServer({ configFile: 'vite.config.ts', logLevel: 'error', server: { host: '127.0.0.1', port: 5286, strictPort: false } })
    await server.listen()
    base = server.resolvedUrls!.local[0].replace(/\/$/, '')
    browser = await launchBrowser(CHROME)
  }, 60_000)

  afterAll(async () => {
    await closeBrowser(browser)
    await closeServer(server)
  })

  async function open(query = 'guess=1', width = 390) {
    const page = await (await browser.createBrowserContext()).newPage()
    await page.setViewport({ width, height: 800, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await page.goto(`${base}/src/testing/logHarness.html?screen=learn&learned=0&fresh=3&${query}`, { waitUntil: 'networkidle0' })
    await page.waitForSelector('.learn-progress')
    return page
  }
  const counted = (page: Page) => page.evaluate(() => Object.values((window as never as { __state: () => { words: Record<string, { repetitions: number }> } }).__state().words).filter((w) => w.repetitions > 0).length)
  const cardNumber = async (page: Page) => Number(((await page.$eval('.learn-progress span', (e) => e.textContent)) ?? '').match(/\d+/)![0])
  const front = '.swipe-layer .word-card'
  const closed = async (page: Page) => (await page.$(`${front} .wc-guess`)) !== null
  const translations = (page: Page) => page.$$eval(`${front} .wc-translation, ${front} .wc-row-text`, (els) => els.length)
  const disabled = (page: Page, selector: string) => page.$eval(selector, (e) => (e as HTMLButtonElement).disabled)
  const next = '.learn-nav .btn-icon:last-child'
  const settle = () => new Promise((resolve) => setTimeout(resolve, 350))

  async function box(page: Page) {
    return (await (await page.$(front))!.boundingBox())!
  }
  const tap = async (page: Page) => {
    const b = await box(page)
    await page.touchscreen.tap(b.x + b.width / 2, b.y + 40) // the card itself, away from the button: the whole card takes it
    await settle()
  }
  async function drag(page: Page, dx: number, back = false) {
    const b = await box(page)
    const x = b.x + b.width / 2
    const y = b.y + 60
    await page.touchscreen.touchStart(x, y)
    for (let i = 1; i <= 6; i++) await page.touchscreen.touchMove(x + (dx * i) / 6, y)
    if (back) for (let i = 5; i >= 0; i--) await page.touchscreen.touchMove(x + (dx * i) / 6, y)
    await page.touchscreen.touchEnd()
    await settle()
  }

  it('a closed card: the Spanish and the question only, the stage line, no way forward, and nothing counted', async () => {
    const page = await open()
    expect(await closed(page)).toBe(true)
    expect(await translations(page)).toBe(0)
    expect(await page.$eval('.learn-stage', (e) => e.textContent)).toContain('Stage 1')
    expect(await page.$eval(`${front} .wc-guess`, (e) => e.textContent)).toBe('What do you think the word means?Tap to check')
    expect((await (await page.$(`${front} .wc-guess`))!.boundingBox())!.height).toBeLessThanOrEqual(90) // a few lines, not the rest of the card
    expect(await page.$eval('.learn-nav .hint', (e) => e.textContent)).toBe('A word counts once you open its translation')
    expect(await disabled(page, next)).toBe(true)
    await page.keyboard.press('ArrowRight')
    await drag(page, -220)
    expect(await cardNumber(page)).toBe(1)
    expect(await counted(page)).toBe(0)
    await page.close()
  }, 60_000)

  it('a drag that comes back is not a tap; a tap opens the card, counts the word and lets it be left; the next card starts closed', async () => {
    const page = await open()
    await drag(page, -60, true)
    expect(await closed(page)).toBe(true)
    await tap(page)
    expect(await closed(page)).toBe(false)
    expect(await translations(page)).toBeGreaterThan(0)
    expect(await counted(page)).toBe(1)
    expect(await disabled(page, next)).toBe(false)
    await drag(page, -220)
    expect(await cardNumber(page)).toBe(2)
    expect(await closed(page)).toBe(true)
    expect(await page.$('.learn-stage')).toBeNull() // the first card only
    expect(await page.$eval('.learn-nav .hint', (e) => e.textContent)).toBe('') // and so is the line about when a word counts
    expect(await counted(page)).toBe(1)
    // back is always open, and the card left open is found open
    await page.keyboard.press('ArrowLeft')
    await settle()
    expect(await cardNumber(page)).toBe(1)
    expect(await closed(page)).toBe(false)
    await page.close()
  }, 60_000)

  it('the question is a button for the keyboard; Finish waits for the last card to be opened', async () => {
    const page = await open()
    for (let i = 1; i <= 3; i++) {
      expect(await cardNumber(page)).toBe(i)
      if (i === 3) expect(await disabled(page, '.learn-finish .btn-primary')).toBe(true)
      await page.focus(`${front} .wc-guess`)
      await page.keyboard.press('Enter')
      await settle()
      expect(await closed(page)).toBe(false)
      if (i < 3) await page.keyboard.press('ArrowRight')
      await settle()
    }
    expect(await counted(page)).toBe(3)
    expect(await disabled(page, '.learn-finish .btn-primary')).toBe(false)
    await page.close()
  }, 60_000)

  it('the empty card under the question takes the tap too', async () => {
    const page = await open()
    const card = await box(page)
    const question = (await (await page.$(`${front} .wc-guess`))!.boundingBox())!
    expect(card.y + card.height - (question.y + question.height)).toBeGreaterThan(40)
    await page.touchscreen.tap(card.x + card.width / 2, card.y + card.height - 20)
    await settle()
    expect(await closed(page)).toBe(false)
    await page.close()
  }, 60_000)

  it('switched off, a card is whole at once and counted when reached, as before; the stage line stays', async () => {
    const page = await open('guess=0')
    expect(await closed(page)).toBe(false)
    expect(await counted(page)).toBe(1)
    expect(await disabled(page, next)).toBe(false)
    expect(await page.$('.learn-stage')).not.toBeNull()
    await page.close()
  }, 60_000)
})

import { existsSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Browser, Page } from 'puppeteer-core'
import { createServer, type ViteDevServer } from 'vite'
import { closeBrowser, closeServer, launchBrowser } from '../testing/browser'

/**
 * The end of a person's first lesson (components/FirstBatchDone.tsx), in a real browser, on the same page as the later offer (src/testing/offerHarness.tsx).
 * Needs a Chrome or Chromium; skipped without one (CHROME_PATH).
 */
const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && existsSync(p))


describe.skipIf(!CHROME)('the end of the first lesson', () => {
  let server: ViteDevServer
  let browser: Browser
  let base: string

  beforeAll(async () => {
    server = await createServer({ configFile: 'vite.config.ts', logLevel: 'error', server: { host: '127.0.0.1', port: 5231, strictPort: false } })
    await server.listen()
    base = server.resolvedUrls!.local[0].replace(/\/$/, '')
    browser = await launchBrowser(CHROME)
  }, 60_000)

  afterAll(async () => {
    await closeBrowser(browser)
    await closeServer(server)
  })

  async function open(query = '', width = 390) {
    const page = await (await browser.createBrowserContext()).newPage()
    await page.setViewport({ width, height: 800, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await page.goto(`${base}/src/testing/offerHarness.html?${query.includes('limit=') ? '' : 'limit=5&'}${query}`, { waitUntil: 'networkidle0' })
    await page.waitForSelector('.screen-header')
    return page
  }

  type Log = { writes: Record<string, unknown>[]; updates: Record<string, unknown>[]; asked: number }
  const log = (page: Page) => page.evaluate(() => (window as never as { __reminders: Log }).__reminders)
  const shown = (page: Page, selector: string) => page.$$eval(selector, (els) => els.map((e) => e.textContent))
  const actions = (page: Page) => page.$('.post-batch-actions')

  async function finish(query = '', width = 390) {
    const page = await open(query, width)
    await page.waitForSelector('.learn-progress')
    const total = await page.$eval('.learn-progress span', (e) => Number(e.textContent!.match(/\d+/g)![1]))
    for (let i = 1; i < total; i++) {
      await page.keyboard.press('ArrowRight')
      await page.waitForFunction((n) => Number(document.querySelector('.learn-progress span')!.textContent!.match(/\d+/)![0]) === n, {}, i + 1)
    }
    await page.click('.learn-finish .btn-primary')
    await page.waitForSelector('.first-done')
    return page
  }

  /** The lesson ends at the time the page's clock says, so the offered time is worked out the same way here. */
  const offered = (page: Page) =>
    page.evaluate(() => {
      const now = new Date()
      const half = Math.round((now.getHours() * 60 + now.getMinutes()) / 30) * 30
      if (half >= 23 * 60 || half < 7 * 60) return '20:00'
      return `${Math.floor(half / 60)}:${String(half % 60).padStart(2, '0')}`
    })

  it('says what was learned, asks one thing, lists the words, and holds the other ways on until the answer', async () => {
    const page = await finish()
    expect(await shown(page, '.first-done h2')).toEqual(['You learned your first 5 words'])
    expect(await shown(page, '.first-done-count')).toEqual(['Daily goal reached: 5 of 5'])
    expect(await shown(page, '#first-ask-title')).toEqual(['Remind you to review these words tomorrow?'])
    expect(await shown(page, '.first-ask button')).toEqual([`Yes, at ${await offered(page)}`, 'Choose a time', 'No thanks'])
    expect(await page.$$eval('.first-words li', (els) => els.length)).toBe(5)
    expect(await actions(page)).toBeNull()
    expect(await page.$('.practice-offer')).toBeNull()
    expect(await page.$('.reminder-offer')).toBeNull() // not the small card too
    await page.close()
  }, 60_000)

  it('"Yes" writes the row with that time in the one write, and the screen then goes on as any end screen', async () => {
    const page = await finish()
    const time = await offered(page)
    await page.click('.first-yes')
    await page.waitForSelector('.reminder-offer-answer')
    expect((await log(page)).writes).toEqual([{ enabled: true, timezone: 'America/Montevideo', times: [time.padStart(5, '0')] }])
    expect((await log(page)).updates).toEqual([])
    expect(await shown(page, '.reminder-offer-answer')).toEqual([`Done: a reminder tomorrow around ${time}. You can change the time in Settings → Notifications.`])
    expect(await page.$('.first-ask')).toBeNull()
    expect(await actions(page)).not.toBeNull()
    await page.close()
  }, 60_000)

  it('"Choose a time": a chip or any half hour, and that is what is written', async () => {
    const page = await finish()
    await page.click('.first-pick')
    await page.waitForSelector('.first-chips')
    expect(await page.$('.first-words')).toBeNull()
    await page.click('.first-chip:last-child') // Other
    await page.select('.first-select', '07:30')
    expect(await shown(page, '.first-confirm')).toEqual(['Remind me at 7:30'])
    await page.click('.first-confirm')
    await page.waitForSelector('.reminder-offer-answer')
    expect((await log(page)).writes).toEqual([{ enabled: true, timezone: 'America/Montevideo', times: ['07:30'] }])
    await page.close()
  }, 60_000)

  it('"No thanks" asks Telegram nothing and writes no row', async () => {
    const page = await finish()
    await page.click('.first-no')
    await page.waitForSelector('.reminder-offer-answer')
    expect(await log(page)).toEqual({ writes: [], updates: [], asked: 0 })
    expect(await actions(page)).not.toBeNull()
    await page.close()
  }, 60_000)

  it('Home is the one primary button, first, also when the daily goal leaves room for another batch', async () => {
    for (const query of ['', 'limit=20']) {
      const page = await finish(query)
      await page.click('.first-no')
      await page.waitForSelector('.post-batch-actions')
      const buttons = await page.$$eval('.post-batch-actions button', (els) => els.map((e) => [e.textContent, e.classList.contains('btn-primary')]))
      expect(buttons[0]).toEqual(['Back to home', true])
      expect(buttons.slice(1).map(([, primary]) => primary)).toEqual(buttons.slice(1).map(() => false))
      if (query) expect(buttons.map(([text]) => text)).toContain('Learn next batch')
      expect(await shown(page, '.first-done-count')).toEqual([query ? 'New words today: 10 of 20' : 'Daily goal reached: 5 of 5'])
      await page.close()
    }
  }, 60_000)

  it('with the reminder already on there is no question: what was learned, why it returns, and the ways on', async () => {
    const page = await finish('reminder=on')
    expect(await page.$('.first-ask')).toBeNull()
    expect(await page.$$eval('.first-done .post-batch-why', (els) => els.length)).toBe(1)
    expect(await actions(page)).not.toBeNull()
    await page.close()
  }, 60_000)

  it('fits a 320px screen in Russian, with the question and its three answers above the fold', async () => {
    const page = await finish('lang=ru', 320)
    const m = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      width: window.innerWidth,
      height: window.innerHeight,
      bottoms: Array.from(document.querySelectorAll('.first-ask button')).map((b) => b.getBoundingClientRect().bottom),
    }))
    expect(m.scroll).toBeLessThanOrEqual(m.width)
    for (const bottom of m.bottoms) expect(bottom).toBeLessThanOrEqual(m.height)
    await page.close()
  }, 60_000)
})

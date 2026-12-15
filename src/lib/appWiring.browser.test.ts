import { existsSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Browser, HTTPRequest, Page } from 'puppeteer-core'
import { build, createServer, preview, type PreviewServer, type ViteDevServer } from 'vite'
import { closeBrowser, closeServer, launchBrowser } from '../testing/browser'
import { ANON_KEY, createFakeServer, initDataFor } from '../testing/fakeServer'

/**
 * The REAL app, from index.html and main.tsx, in a real browser: Telegram (a stub of its script), the proxy, Supabase's auth and its tables are the fake server
 * (src/testing/fakeServer.ts) answering through request interception, so nothing leaves the machine. Every other test puts one screen on a page and hands it its props;
 * this is the only one that shows what App itself hands them. It exists because a control that depends on a prop from App ("Report a problem" on Learn's card needs the
 * sender) can be fully tested as a component and still be missing in the product when the wiring is wrong. Needs a Chrome or Chromium; skipped without one (CHROME_PATH).
 */
const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && existsSync(p))

const SUPABASE = 'fake-supabase.test'
const PROXY = 'fake-proxy.test'
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
const TELEGRAM_ID = 7

/** What telegram.org/js/telegram-web-app.js would define: a Mini App opened by user 7 on Android. */
const telegramScript = () => `
  window.Telegram = { WebApp: { initData: ${JSON.stringify(initDataFor(TELEGRAM_ID))}, initDataUnsafe: { user: { id: ${TELEGRAM_ID}, first_name: 'T' } }, platform: 'android', colorScheme: 'light', themeParams: {}, version: '8.0',
    isVersionAtLeast: () => true, ready() {}, expand() {}, close() {}, onEvent() {}, offEvent() {}, enableClosingConfirmation() {}, disableClosingConfirmation() {},
    BackButton: { show() {}, hide() {}, onClick() {}, offClick() {}, isVisible: false }, HapticFeedback: { impactOccurred() {}, selectionChanged() {}, notificationOccurred() {} } } }`

/** The same checks twice: on the dev server (the source, in StrictMode) and on a production build, which is what ships (minified, and with the Supabase client in it only because the build was given its address). */
for (const mode of ['dev server', 'production build'] as const)
describe.skipIf(!CHROME)(`the real app (${mode}): what App hands its screens`, () => {
  let server: ViteDevServer | PreviewServer
  let browser: Browser
  let base: string
  const saved: Record<string, string | undefined> = {}
  const env = { VITE_SUPABASE_URL: `https://${SUPABASE}`, VITE_SUPABASE_ANON_KEY: ANON_KEY, VITE_PROXY_URL: `https://${PROXY}` }

  beforeAll(async () => {
    // Vite takes VITE_* variables from the process before the .env files, so the app is built against the fake addresses; the interception below answers (or aborts) anything else.
    for (const [key, value] of Object.entries(env)) {
      saved[key] = process.env[key]
      process.env[key] = value
    }
    if (mode === 'dev server') {
      const dev = await createServer({ configFile: 'vite.config.ts', logLevel: 'error', server: { host: '127.0.0.1', port: 5274, strictPort: false } })
      await dev.listen()
      server = dev
    } else {
      // Built here, with the fake addresses, into a folder that git ignores. A build made without them has no Supabase client in it at all (the bundler drops the dead branch),
      // which is why `npm run build` on a machine without the variables cannot tell whether the real wiring works.
      const outDir = 'node_modules/.cache/app-wiring-dist'
      await build({ configFile: 'vite.config.ts', logLevel: 'error', build: { outDir, emptyOutDir: true } })
      server = await preview({ configFile: 'vite.config.ts', logLevel: 'error', build: { outDir }, preview: { host: '127.0.0.1', port: 5275, strictPort: false } })
    }
    base = server.resolvedUrls!.local[0].replace(/\/$/, '')
    browser = await launchBrowser(CHROME)
  }, 180_000)

  afterAll(async () => {
    await closeBrowser(browser)
    await closeServer(server as { close: () => Promise<void> } | undefined)
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })

  /** Opens the app signed in as the Telegram user, with a settled account (the intro done, the reminder offer made) so Home is the first screen. */
  async function open(options: { seed?: (fake: ReturnType<typeof createFakeServer>) => void; first?: string } = {}) {
    const fake = createFakeServer()
    fake.users.set(TELEGRAM_ID, 'user-1')
    fake.tables.set('user_settings', [{ user_id: 'user-1', settings: { onboarding_done: true, ui_language: 'en', daily_new_word_limit: 10, reminder_offer_shown: true, hints_seen: ['tour', 'home-wotd', 'word-queue'] } }])
    options.seed?.(fake)
    const page = await (await browser.createBrowserContext()).newPage()
    const outside: string[] = []
    await page.setRequestInterception(true)
    page.on('request', (req: HTTPRequest) => {
      void (async () => {
        const url = new URL(req.url())
        if (url.hostname === '127.0.0.1') return void (await req.continue())
        if (url.hostname === 'telegram.org') return void (await req.respond({ status: 200, contentType: 'application/javascript', body: telegramScript() }))
        if (url.hostname.startsWith('fonts.')) return void (await req.respond({ status: 200, contentType: 'text/css', body: '' }))
        if (url.hostname !== SUPABASE && url.hostname !== PROXY) {
          outside.push(url.hostname) // nothing real may be reached
          return void (await req.abort())
        }
        if (req.method() === 'OPTIONS') return void (await req.respond({ status: 204, headers: CORS }))
        const body = req.postData()
        const answer = await fake.fetch(new Request(req.url(), { method: req.method(), headers: req.headers(), ...(body ? { body } : {}) }))
        const headers: Record<string, string> = { ...CORS }
        answer.headers.forEach((value, key) => (headers[key] = value))
        await req.respond({ status: answer.status, headers, body: await answer.text() })
      })()
    })
    await page.setViewport({ width: 390, height: 800, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await page.goto(`${base}/`, { waitUntil: 'networkidle0' })
    await page.waitForSelector(options.first ?? '.home .home-actions', { timeout: 30_000 })
    return { page, fake, outside }
  }

  const press = async (page: Page, selector: string) => {
    await page.waitForSelector(selector)
    await page.click(selector)
  }

  it('signs in as the Telegram user and reaches Home through the fake server alone', async () => {
    const { page, fake, outside } = await open()
    expect(outside).toEqual([]) // nothing but the fakes and the dev server was asked
    expect(fake.log.some((l) => l.url === '/auth/v1/user' && l.status === 200)).toBe(true)
    expect(fake.log.some((l) => l.url === '/rest/v1/user_settings' && l.method === 'GET' && l.role === 'authenticated')).toBe(true)
    await page.close()
  }, 90_000)
  it('a new account goes from the intro to the start screen and into its first lesson, can turn the reminder on there, and finds the tour on Home afterwards', async () => {
    const { page, fake, outside } = await open({ seed: (f) => void f.tables.set('user_settings', []), first: '.onboarding' })
    // through the intro: Continue / Done in its footer, and Skip in the placement test
    for (let i = 0; i < 20 && (await page.$('.onboarding')); i++) {
      await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('.onboarding button')).filter((b) => !b.disabled)
        const next = buttons.find((b) => /^(Continue|Done)$/.test(b.textContent!.trim())) ?? buttons.find((b) => /skip/i.test(b.textContent!))
        next?.click()
      })
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
    await page.waitForSelector('.start-screen')
    expect(await page.$eval('.start-body p', (e) => e.textContent)).toBe('Your first 5 words — a couple of minutes')
    await press(page, '.start-body .btn-primary')

    await page.waitForSelector('.learn-progress')
    const total = await page.$eval('.learn-progress span', (e) => Number(e.textContent!.match(/\d+/g)![1]))
    expect(total).toBe(5)
    // a new account guesses first: each card is opened with a tap before it can be left
    for (let i = 1; i < total; i++) {
      await press(page, '.swipe-layer .wc-guess')
      await page.keyboard.press('ArrowRight')
      await page.waitForFunction((n) => Number(document.querySelector('.learn-progress span')!.textContent!.match(/\d+/)![0]) === n, {}, i + 1)
    }
    await press(page, '.swipe-layer .wc-guess')
    await press(page, '.learn-finish .btn-primary')
    await page.waitForSelector('.first-ask')
    await page.evaluate(() => {
      ;(window as never as { Telegram: { WebApp: { requestWriteAccess: (cb: (ok: boolean) => void) => void } } }).Telegram.WebApp.requestWriteAccess = (cb) => cb(true)
    })
    await press(page, '.first-yes')
    await page.waitForSelector('.reminder-offer-answer')
    expect(fake.rows('reminders')).toHaveLength(1)
    expect(fake.rows('reminders')[0]).toMatchObject({ user_id: 'user-1', enabled: true })
    expect((fake.rows('reminders')[0].times as string[])[0]).toMatch(/^\d\d:(00|30)$/)
    // the steps were counted by name, with nothing else in the call
    const counted = fake.log.filter((l) => l.url.startsWith('/rest/v1/rpc/funnel_hit'))
    expect(counted.length).toBeGreaterThan(0)

    await page.evaluate(() => Array.from(document.querySelectorAll<HTMLButtonElement>('.post-batch-actions button')).find((b) => b.textContent === 'Back to home')!.click())
    await page.waitForSelector('.tour-card', { timeout: 10_000 })
    expect(outside).toEqual([])
    await page.close()
  }, 120_000)

  const signedInAs = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('sb-fake-supabase-auth-token') ?? 'null') as { user?: { id?: string } } | null)?.user?.id ?? null)
  const deviceKeys = (page: Page, userId: string) => page.evaluate((id) => Object.keys(localStorage).filter((k) => k.includes(id)), userId)

  /** The account was deleted and the app has started over: a new account through Telegram, the intro, and nothing of the old one left on the device. */
  async function startedOver(page: Page, fake: ReturnType<typeof createFakeServer>) {
    await page.waitForFunction(() => (localStorage.getItem('sb-fake-supabase-auth-token') ?? '').includes('"id":"user-2"'), { timeout: 15_000 })
    await page.waitForSelector('.onboarding', { timeout: 15_000 })
    expect(await signedInAs(page)).toBe('user-2')
    expect(fake.users.get(TELEGRAM_ID)).toBe('user-2')
    expect(await deviceKeys(page, 'user-1')).toEqual([])
    expect(fake.rows('user_progress').filter((r) => r.user_id === 'user-1')).toEqual([])
  }

  it('an account deleted on the server while the app is closed: the next open starts over instead of using the old session', async () => {
    const { page, fake, outside } = await open()
    await page.evaluate(() => localStorage.setItem('riopalabras.writeQueue.v1.user-1', JSON.stringify({ v: 1, userId: 'user-1', savedAt: Date.now(), settings: { patch: { streak_count: 3 }, at: { streak_count: Date.now() } } })))
    fake.deleteUser('user-1')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await startedOver(page, fake)
    expect(outside).toEqual([])
    await page.close()
  }, 90_000)

  it('deleted, and its session expired before the next open: the app signs in anew and drops what it held for the replaced account, not for another', async () => {
    const { page, fake } = await open()
    await page.evaluate(() => {
      localStorage.setItem('riopalabras.writeQueue.v1.user-1', '{}')
      localStorage.setItem('riopalabras.writeQueue.v1.someone-else', '{}')
      const session = JSON.parse(localStorage.getItem('sb-fake-supabase-auth-token')!) as { expires_at: number }
      localStorage.setItem('sb-fake-supabase-auth-token', JSON.stringify({ ...session, expires_at: 1 }))
    })
    fake.deleteUser('user-1')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await startedOver(page, fake)
    expect(await deviceKeys(page, 'someone-else')).toEqual(['riopalabras.writeQueue.v1.someone-else'])
    expect(await page.evaluate(() => localStorage.getItem('riopalabras.account.v1.7'))).toBe('user-2')
    await page.close()
  }, 90_000)

  it('deleted while the app is open: the first save that fails starts it over', async () => {
    const { page, fake } = await open()
    fake.deleteUser('user-1')
    await press(page, '[data-tile="learn"]')
    await press(page, '.swipe-layer .wc-guess') // the first card's word is saved as it is opened: refused by the key to auth.users (23503)
    await startedOver(page, fake)
    expect(fake.log.some((l) => l.url === '/rest/v1/user_progress' && l.status === 409)).toBe(true)
    await page.close()
  }, 90_000)

  it('deleted while the app is open, with saves refused as 42501: signing in again finds another account, and that starts it over too', async () => {
    const { page, fake } = await open()
    fake.deleteUser('user-1')
    fake.break.forbidWrites = true
    await press(page, '[data-tile="learn"]') // other writes are refused as soon as the tile is pressed; the card need not be opened
    await startedOver(page, fake)
    await page.close()
  }, 90_000)

  it('a save that fails for an account that exists starts nothing over', async () => {
    const { page, fake } = await open()
    fake.break.forbidWrites = true
    await press(page, '[data-tile="learn"]')
    await press(page, '.swipe-layer .wc-guess')
    await page.waitForSelector('.learn-progress')
    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(await signedInAs(page)).toBe('user-1')
    expect(await page.$('.learn-progress')).not.toBeNull()
    expect(await deviceKeys(page, 'user-1')).not.toEqual([]) // what could not be sent is still on the device
    await page.close()
  }, 90_000)

  /** Types into the open report form and sends it; waits for the form to go. */
  async function sendFromForm(page: Page, message: string, fake?: ReturnType<typeof createFakeServer>) {
    await page.waitForSelector('textarea.form-input')
    await page.type('textarea.form-input', message)
    await press(page, 'button[type="submit"]')
    await page.waitForFunction(() => !document.querySelector('textarea.form-input'), { timeout: 8000 }).catch(async (e) => {
      throw new Error(`the form stayed: ${await page.evaluate(() => document.querySelector('form')?.textContent)} :: ${JSON.stringify(fake?.log.slice(-2))} :: ${e}`)
    })
  }
  const reports = (fake: ReturnType<typeof createFakeServer>) => fake.rows('feedback')

  it('Learn\'s card has "Report a problem with this word" under the hide button, and a report from it reaches the server as a word report from Learn', async () => {
    const { page, fake } = await open()
    await press(page, '[data-tile="learn"]')
    await page.waitForSelector('.learn-known')
    expect(await page.$eval('.learn-known .known-btn', (e) => e.textContent)).toBe('Hide: already known or not needed')
    // the control the product must show: the sender App was given is the reason it is there at all
    expect(await page.$eval('.learn-report .known-btn', (e) => e.textContent)).toBe('Report a problem with this word')
    expect(await page.evaluate(() => document.querySelector('.learn-known')!.nextElementSibling?.className)).toBe('learn-report') // and it sits right under it
    await press(page, '.learn-report .known-btn')
    await sendFromForm(page, 'The translation of this word is wrong.', fake)
    await page.waitForSelector('.learn-report .detail-note') // the line that says it went
    await page.waitForFunction(() => document.querySelectorAll('.learn-report').length === 1)
    expect(reports(fake)).toHaveLength(1)
    expect(reports(fake)[0]).toMatchObject({ user_id: 'user-1', kind: 'word', screen: 'learn', message: 'The translation of this word is wrong.', platform: 'android', ui_language: 'en' })
    expect(typeof reports(fake)[0].es_word).toBe('string')
    await page.close()
  }, 90_000)

  it('the word detail screen has "Report a problem with this word" too, and a report from it reaches the server as a word report from the detail screen', async () => {
    const { page, fake } = await open()
    await press(page, 'button.wotd') // the word of the day row, which is itself the button that opens the word
    await page.waitForSelector('.link-btn')
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.link-btn')).some((b) => b.textContent === 'Report a problem with this word'))
    await page.evaluate(() => (Array.from(document.querySelectorAll('.link-btn')).find((b) => b.textContent === 'Report a problem with this word') as HTMLElement).click())
    await sendFromForm(page, 'The example is odd.')
    expect(reports(fake)).toHaveLength(1)
    expect(reports(fake)[0]).toMatchObject({ user_id: 'user-1', kind: 'word', screen: 'word', message: 'The example is odd.' })
    await page.close()
  }, 90_000)
})

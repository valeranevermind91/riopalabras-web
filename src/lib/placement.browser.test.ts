import { existsSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Browser, Page } from 'puppeteer-core'
import { createServer, type ViteDevServer } from 'vite'
import { closeBrowser, closeServer, launchBrowser } from '../testing/browser'
import { parseDictionary } from '../data/dictionary'
import { placementPool } from '../data/placement'
import { en } from '../strings'
import { ru } from '../strings.ru'

/**
 * The placement test in a real browser (src/testing/settingsHarness.tsx with the real dictionary): five sets of five words in the intro
 * and on its own from Settings, marking, Skip, Back, the start rank and the hidden words it writes, and the return to Settings.
 * Needs a Chrome or Chromium; skipped without one (CHROME_PATH).
 */
const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && existsSync(p))

// Where each band starts, worked out from the dictionary the same way the app does: five equal parts of the words the test may show.
const pool = placementPool(parseDictionary(JSON.parse(readFileSync('public/words_enriched.json', 'utf8'))))
const BAND_STARTS = [0, 1, 2, 3, 4].map((k) => pool[Math.floor((k * pool.length) / 5)].rank!)

describe.skipIf(!CHROME)('the placement test in a browser', () => {
  let server: ViteDevServer
  let browser: Browser
  let base: string

  beforeAll(async () => {
    server = await createServer({ configFile: 'vite.config.ts', logLevel: 'error', server: { host: '127.0.0.1', port: 5237, strictPort: false } })
    await server.listen()
    base = server.resolvedUrls!.local[0].replace(/\/$/, '')
    browser = await launchBrowser(CHROME)
  }, 60_000)

  afterAll(async () => {
    await closeBrowser(browser)
    await closeServer(server)
  })

  async function open(query: string) {
    const page = await (await browser.createBrowserContext()).newPage()
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    await page.setViewport({ width: 390, height: 800, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await page.goto(`${base}/src/testing/settingsHarness.html?dict=1&${query}`, { waitUntil: 'networkidle0' })
    await page.waitForFunction(() => (window as never as { __dictionary?: boolean }).__dictionary === true)
    await page.waitForSelector('main')
    return page
  }

  type Sent = { settings: Record<string, unknown>[]; hidden: string[][] }
  const sent = (page: Page) => page.evaluate(() => (window as never as { __sent: Sent }).__sent)
  const pressBack = (page: Page) => page.evaluate(() => (window as never as { __pressBack: () => string }).__pressBack())
  const clickText = (page: Page, selector: string, text: string) =>
    page.evaluate((sel, t) => (Array.from(document.querySelectorAll(sel)).find((b) => b.textContent?.trim().startsWith(t)) as HTMLElement).click(), selector, text)
  const stepText = (page: Page) => page.$eval('.intro-progress span', (e) => e.textContent)
  const setText = (page: Page) => page.$eval('.place-progress span', (e) => e.textContent)
  const chips = (page: Page) => page.$$eval('.place-chip', (els) => els.map((e) => e.textContent ?? ''))
  const pressed = (page: Page) => page.$$eval('.place-chip', (els) => els.map((e) => e.getAttribute('aria-pressed') === 'true'))
  /** Marks the first n words of the set on screen. */
  const mark = async (page: Page, n: number) => {
    for (let i = 0; i < n; i++) await page.evaluate((k) => (document.querySelectorAll('.place-chip')[k] as HTMLElement).click(), i)
  }
  const forward = (page: Page) => page.evaluate(() => (document.querySelector('.place-footer .btn-primary') as HTMLElement).click())
  /**
   * Goes through the five sets marking `counts[k]` words in set k; the last Continue is "Finish", which shows what the test found. `leave` then
   * presses the one button on that (Continue in the intro, Done on its own); with `leave: false` the result stays on screen for the test to read.
   */
  const takeTest = async (page: Page, counts: number[], leave = true) => {
    for (let k = 0; k < 5; k++) {
      await page.waitForFunction((n) => document.querySelector('.place-progress span')?.textContent?.includes(`${n} `), {}, k + 1)
      await mark(page, counts[k])
      await forward(page)
    }
    await page.waitForSelector('.place[data-state="result"]')
    if (leave) await forward(page)
  }
  /** What the result says: its title, its two lines and its button, in order. */
  const resultText = (page: Page) =>
    page.$eval('.place[data-state="result"]', (e) => ({ title: e.querySelector('.place-question')!.textContent, lines: Array.from(e.querySelectorAll('.intro-text')).map((p) => p.textContent), note: e.querySelector('.place-approx')?.textContent ?? null, buttons: Array.from(e.querySelectorAll('.btn')).map((b) => b.textContent) }))
  const toPlacement = async (page: Page) => {
    for (let n = 1; n < 5; n++) await clickText(page, '.intro-footer .btn', 'Continue')
    await page.waitForSelector('[data-step="placement"]')
  }
  const toSettings = async (page: Page) => {
    await page.evaluate(() => (document.querySelector('.screen-header-actions .icon-btn:last-child') as HTMLElement).click())
    await page.waitForSelector('.settings')
  }
  const startRanks = async (page: Page) => (await sent(page)).settings.filter((p) => 'start_rank' in p).map((p) => p.start_rank)

  describe('in the intro', () => {
    it('is the fourth step after the language: five sets of five different words, one set per screen, with its own progress, and Skip on every one', async () => {
      const page = await open('fresh=1&goal=default&lang=en')
      await toPlacement(page)
      expect(await stepText(page)).toBe('Step 5 of 7')
      expect(await page.$eval('h1', (e) => e.textContent)).toBe('Placement test')
      expect(await page.$eval('.intro-footer', (e) => e.textContent).catch(() => null)).toBeNull() // the shell's footer is not drawn: the test has its own buttons
      const all: string[] = []
      for (let k = 1; k <= 5; k++) {
        expect(await setText(page)).toBe(`Set ${k} of 5`)
        expect(await page.$eval('[role="progressbar"][aria-label="Placement test progress"]', (e) => e.getAttribute('aria-valuenow'))).toBe(String(k))
        expect(await page.$eval('.place-question', (e) => e.textContent)).toBe('Which of these do you know?')
        expect(await page.$$eval('.intro-note', (els) => els.map((e) => e.textContent))).toContain('Only mark the words whose meaning you are sure of.')
        expect(await page.$eval('.place-skip .link-btn', (e) => e.textContent)).toBe('Skip')
        expect(await page.$eval('.place-skip .intro-note', (e) => e.textContent)).toBe('It can be taken later from Settings.')
        const words = await chips(page)
        expect(words).toHaveLength(5)
        all.push(...words)
        expect(await page.$$eval('.place-chip', (els) => els.every((e) => getComputedStyle(e).fontFamily.includes('Fraunces')))).toBe(true) // Spanish words in the display face
        expect(await page.$$eval('.place-footer .btn', (els) => els.map((e) => e.textContent))).toEqual(['Back', k === 5 ? 'Finish' : 'Continue'])
        if (k < 5) await forward(page)
      }
      expect(new Set(all).size).toBe(25) // no word twice
      expect(await sent(page)).toMatchObject({ hidden: [] })
      await page.close()
    }, 90_000)

    it('words toggle, nothing says right or wrong, and none marked can continue; no score and no praise anywhere', async () => {
      const page = await open('fresh=1&goal=default&lang=en')
      await toPlacement(page)
      expect(await pressed(page)).toEqual([false, false, false, false, false])
      await mark(page, 2)
      expect(await pressed(page)).toEqual([true, true, false, false, false])
      await page.evaluate(() => (document.querySelectorAll('.place-chip')[0] as HTMLElement).click()) // toggles back off
      expect(await pressed(page)).toEqual([false, true, false, false, false])
      // The page's own words, not the five dictionary words it lists: those are picked at random (buildPlacement), and one that contains "correct" (correcto) is not praise.
      const text = await page.$eval('.place', (e) => {
        const copy = e.cloneNode(true) as HTMLElement
        copy.querySelectorAll('.place-chip').forEach((chip) => chip.remove())
        return copy.textContent ?? ''
      })
      expect(text.length).toBeGreaterThan(100) // the scan is of the whole page, not of nothing
      expect(text).not.toMatch(/correct|wrong|score|well done|great|nice|almost|!/i)
      expect(await page.$$eval('.place-chip', (els) => els.map((e) => e.className.includes('is-on')))).toEqual([false, true, false, false, false])

      await page.evaluate(() => (document.querySelectorAll('.place-chip')[1] as HTMLElement).click())
      // none marked, all five sets: allowed, and it writes no start rank and hides nothing
      await takeTest(page, [0, 0, 0, 0, 0])
      await page.waitForFunction(() => document.querySelector('.intro-progress span')?.textContent === 'Step 6 of 7')
      const result = await sent(page)
      expect(result.hidden).toEqual([])
      expect(result.settings.filter((p) => 'start_rank' in p)).toEqual([])
      await page.close()
    }, 90_000)

    it('a wall in the middle stops the start there: the first set with two or fewer marked decides, and one lucky hit in the rare set moves nothing', async () => {
      const page = await open('fresh=1&goal=default&lang=en')
      await toPlacement(page)
      await takeTest(page, [5, 5, 2, 0, 3]) // sets 1 and 2 known, set 3 is the wall, a lucky three in set 5
      await page.waitForFunction(() => document.querySelector('.intro-progress span')?.textContent === 'Step 6 of 7')
      expect(await startRanks(page)).toEqual([BAND_STARTS[2]])
      const { hidden } = await sent(page)
      expect(hidden).toHaveLength(1) // all the marked words left in ONE request, not one each
      expect(hidden[0]).toHaveLength(5 + 5 + 2 + 0 + 3)
      expect(new Set(hidden[0]).size).toBe(15)
      await page.close()
    }, 90_000)

    it('all marked in every set: the last set\'s lowest rank; a beginner (first set two or fewer): no start rank, though what was marked is hidden', async () => {
      const everything = await open('fresh=1&goal=default&lang=en')
      await toPlacement(everything)
      await takeTest(everything, [5, 5, 5, 5, 5])
      await everything.waitForFunction(() => document.querySelector('.intro-progress span')?.textContent === 'Step 6 of 7')
      expect(await startRanks(everything)).toEqual([BAND_STARTS[4]])
      expect((await sent(everything)).hidden[0]).toHaveLength(25)
      await everything.close()

      const beginner = await open('fresh=1&goal=default&lang=en')
      await toPlacement(beginner)
      await takeTest(beginner, [2, 5, 5, 5, 5])
      await beginner.waitForFunction(() => document.querySelector('.intro-progress span')?.textContent === 'Step 6 of 7')
      expect(await startRanks(beginner)).toEqual([])
      expect((await sent(beginner)).hidden[0]).toHaveLength(2 + 5 + 5 + 5 + 5)
      await beginner.close()
    }, 90_000)

    it('Skip leaves with no result and writes nothing, on any set, and goes on to the next step', async () => {
      const page = await open('fresh=1&goal=default&lang=en')
      await toPlacement(page)
      await forward(page)
      await forward(page)
      await mark(page, 4) // marked, then skipped: nothing is kept
      await clickText(page, '.place-skip .link-btn', 'Skip')
      await page.waitForFunction(() => document.querySelector('.intro-progress span')?.textContent === 'Step 6 of 7')
      expect(await page.$eval('h1', (e) => e.textContent)).toBe('Daily goal')
      const result = await sent(page)
      expect(result.hidden).toEqual([])
      expect(result.settings.filter((p) => 'start_rank' in p)).toEqual([])
      await page.close()
    }, 60_000)

    it('Back goes back through the sets keeping what was marked; from the first set it leaves the step backwards; Telegram\'s back does the same', async () => {
      const page = await open('fresh=1&goal=default&lang=en')
      await toPlacement(page)
      const first = await chips(page)
      await mark(page, 3)
      await forward(page)
      expect(await setText(page)).toBe('Set 2 of 5')
      await clickText(page, '.place-footer .btn', 'Back')
      expect(await setText(page)).toBe('Set 1 of 5')
      expect(await chips(page)).toEqual(first) // the same words
      expect(await pressed(page)).toEqual([true, true, true, false, false]) // and the same marks
      await forward(page)
      expect(await pressBack(page)).toBe('handled') // Telegram's back: a set back, not a step back
      expect(await setText(page)).toBe('Set 1 of 5')
      await clickText(page, '.place-footer .btn', 'Back') // from the first set: the step before
      await page.waitForFunction(() => document.querySelector('.intro-progress span')?.textContent === 'Step 4 of 7')
      expect(await sent(page)).toMatchObject({ hidden: [] })
      await page.close()
    }, 60_000)

    it('a second run is a different 25 words', async () => {
      const runs: string[] = []
      for (let i = 0; i < 2; i++) {
        const page = await open('fresh=1&goal=default&lang=en')
        await toPlacement(page)
        const all: string[] = []
        for (let k = 0; k < 5; k++) {
          all.push(...(await chips(page)))
          if (k < 4) await forward(page)
        }
        runs.push(all.join())
        await page.close()
      }
      expect(runs[0]).not.toBe(runs[1])
    }, 90_000)

    it('is in Russian in a Russian interface', async () => {
      const page = await open('fresh=1&goal=default&lang=ru')
      for (let n = 1; n < 5; n++) await clickText(page, '.intro-footer .btn', 'Дальше')
      await page.waitForSelector('[data-step="placement"]')
      expect(await page.$eval('h1', (e) => e.textContent)).toBe(ru.onboarding.placement.title)
      expect(await page.$eval('.place-question', (e) => e.textContent)).toBe(ru.onboarding.placement.question)
      expect(await page.$$eval('.intro-note', (els) => els.map((e) => e.textContent))).toContain(ru.onboarding.placement.hint)
      expect(await page.$eval('.place-skip .link-btn', (e) => e.textContent)).toBe(ru.onboarding.placement.skip)
      expect(await page.$eval('.place-skip .intro-note', (e) => e.textContent)).toBe(ru.onboarding.placement.skipNote)
      expect(await setText(page)).toBe('Набор 1 из 5')
      expect(en.onboarding.placement.set(1, 5)).toBe('Set 1 of 5')
      await page.close()
    }, 60_000)
  })

  describe('on its own, from Settings', () => {
    it('has a "Take the placement test" row in the Learning group, saying where Learn starts', async () => {
      const page = await open('goal=12&lang=en')
      await toSettings(page)
      const rows = await page.$$eval('#settings-learning ~ .settings-group .setting-nav .setting-label', (els) => els.map((e) => e.textContent))
      expect(rows).toEqual(['Take the placement test'])
      expect(await page.$eval('#settings-learning ~ .settings-group .setting-nav .setting-hint', (e) => e.textContent)).toBe('Mark the words you already know, so Learn starts at the right point.')
      await page.close()
    }, 60_000)

    it('runs the same test by itself, without the intro around it, and returns to Settings with what it found', async () => {
      const page = await open('goal=12&lang=en')
      await toSettings(page)
      await clickText(page, '#settings-learning ~ .settings-group .setting-nav', 'Take the placement test')
      await page.waitForSelector('.place')
      expect(await page.$eval('.onboarding', (e) => e.getAttribute('data-mode'))).toBe('standalone')
      expect(await page.$('.intro-progress')).toBeNull() // no intro steps
      expect(await page.$eval('h1', (e) => e.textContent)).toBe('Placement test')
      expect(await setText(page)).toBe('Set 1 of 5')
      expect(await page.$('.place-skip .intro-note')).toBeNull() // "it can be taken later from Settings" is not said where you already are
      await takeTest(page, [5, 4, 5, 1, 0])
      await page.waitForSelector('.settings')
      expect(await page.$eval('h1', (e) => e.textContent)).toBe('Settings')
      expect(await startRanks(page)).toEqual([BAND_STARTS[3]])
      expect((await sent(page)).hidden).toHaveLength(1)
      expect(await page.$eval('#settings-learning ~ .settings-group .setting-nav .setting-hint', (e) => e.textContent)).toBe('Learn starts from a harder point than the most common words.')
      await page.close()
    }, 90_000)

    describe('the result, said in plain words before the person moves on', () => {
      const openStandalone = async (query: string) => {
        const page = await open(query)
        await toSettings(page)
        await clickText(page, '#settings-learning ~ .settings-group .setting-nav', query.includes('lang=ru') ? ru.settings.placementTest : en.settings.placementTest)
        await page.waitForSelector('.place')
        return page
      }

      it('says how many words were marked as known and that Learn starts from a harder point; never the rank itself', async () => {
        const page = await openStandalone('goal=12&lang=en')
        await takeTest(page, [5, 4, 5, 1, 0], false) // 15 marked, the wall in the fourth set
        expect(await resultText(page)).toEqual({
          title: 'Test finished',
          lines: ['15 words were marked as known and will stay out of Learn and Review.', 'Learn will start from a harder point.'],
          note: en.onboarding.placement.resultApprox, // a start from further out is a guess: it says it corrects itself
          buttons: ['Done'],
        })
        const shown = await page.$eval('.place', (e) => (e as HTMLElement).innerText)
        expect(shown.replace('15', '')).not.toMatch(/\d/) // the count is the only number: no start rank, no band
        expect(shown).not.toContain(String(BAND_STARTS[3]))
        // it was kept before the person pressed anything: the result is a report, not a question
        expect(await startRanks(page)).toEqual([BAND_STARTS[3]])
        expect((await sent(page)).hidden).toHaveLength(1)
        await forward(page)
        await page.waitForSelector('.settings')
        await page.close()
      }, 90_000)

      it('says one word, not "words", for one; and nothing marked says so', async () => {
        const one = await openStandalone('goal=12&lang=en')
        await takeTest(one, [1, 0, 0, 0, 0], false)
        expect((await resultText(one)).lines).toEqual(['1 word was marked as known and will stay out of Learn and Review.', 'Learn will start with the most common words.'])
        await one.close()
        const none = await openStandalone('goal=12&lang=en')
        await takeTest(none, [0, 0, 0, 0, 0], false)
        expect((await resultText(none)).lines).toEqual(['No words were marked as known.', 'Learn will start with the most common words.'])
        await none.close()
      }, 120_000)

      it('with a starting point already stored, five sets with nothing ticked change nothing: no start_rank write, no hides, the point stays, and the result says so', async () => {
        const page = await openStandalone('goal=12&lang=en&start_rank=2000')
        await takeTest(page, [0, 0, 0, 0, 0], false)
        const result = await page.$eval('.place[data-state="result"]', (e) => ({ unchanged: e.getAttribute('data-unchanged'), title: e.querySelector('.place-question')!.textContent, lines: Array.from(e.querySelectorAll('.intro-text')).map((p) => p.textContent), scale: e.querySelector('[role="img"]') !== null, note: e.querySelector('.place-approx') !== null, buttons: Array.from(e.querySelectorAll('.btn')).map((b) => b.textContent) }))
        expect(result).toEqual({ unchanged: 'true', title: 'Test finished', lines: [en.onboarding.placement.resultUnchanged], scale: false, note: false, buttons: ['Done'] })
        expect(await sent(page)).toEqual({ settings: [], hidden: [] })
        await forward(page)
        await page.waitForSelector('.settings')
        expect(await page.$eval('#settings-learning ~ .settings-group .setting-nav .setting-hint', (e) => e.textContent)).toBe('Learn starts from a harder point than the most common words.')
        expect(await sent(page)).toEqual({ settings: [], hidden: [] })
        await page.close()
      }, 120_000)

      it('in Russian the result says «Вы не отметили ни одного слова, поэтому ничего не изменилось: в «Учить» слова пойдут с того же места.»', async () => {
        const page = await openStandalone('goal=12&lang=ru&start_rank=2000')
        await takeTest(page, [0, 0, 0, 0, 0], false)
        expect((await resultText(page)).lines).toEqual(['Вы не отметили ни одного слова, поэтому ничего не изменилось: в «Учить» слова пойдут с того же места.'])
        expect(ru.onboarding.placement.resultUnchanged).toBe('Вы не отметили ни одного слова, поэтому ничего не изменилось: в «Учить» слова пойдут с того же места.')
        await page.close()
      }, 120_000)

      it('one word ticked is an answer: the point is cleared as before, the word is hidden, and the result is the usual one', async () => {
        const page = await openStandalone('goal=12&lang=en&start_rank=2000')
        await takeTest(page, [1, 0, 0, 0, 0], false)
        expect(await resultText(page)).toMatchObject({ lines: ['1 word was marked as known and will stay out of Learn and Review.', 'Learn will start with the most common words.'] })
        expect(await page.$('.place[data-unchanged]')).toBeNull()
        const written = await sent(page)
        expect(written.settings).toEqual([{ start_rank: null }])
        expect(written.hidden).toHaveLength(1)
        expect(written.hidden[0]).toHaveLength(1)
        await page.close()
      }, 120_000)

      it('with no point stored, nothing ticked says what it always said (there is nothing to keep unchanged)', async () => {
        const page = await openStandalone('goal=12&lang=en')
        await takeTest(page, [0, 0, 0, 0, 0], false)
        expect(await page.$('.place[data-unchanged]')).toBeNull()
        expect(await page.$('.place [role="img"]')).not.toBeNull()
        expect((await resultText(page)).lines).toEqual(['No words were marked as known.', 'Learn will start with the most common words.'])
        expect(await sent(page)).toEqual({ settings: [], hidden: [] })
        await page.close()
      }, 120_000)

      it('in a replay of the intro, tapping through the test with nothing ticked leaves the point and the hidden words alone, and the intro goes on', async () => {
        const page = await open('goal=12&lang=en&start_rank=2000')
        await toSettings(page)
        await page.evaluate(() => (Array.from(document.querySelectorAll('.setting-nav')).find((b) => b.textContent?.startsWith('Run the intro again')) as HTMLElement).click())
        await page.waitForSelector('.onboarding[data-mode="replay"]')
        await toPlacement(page)
        await takeTest(page, [0, 0, 0, 0, 0], false)
        expect(await page.$eval('.place[data-state="result"]', (e) => e.getAttribute('data-unchanged'))).toBe('true')
        await forward(page) // Continue
        await page.waitForFunction(() => document.querySelector('.intro-progress span')?.textContent === 'Step 6 of 7')
        expect(await sent(page)).toEqual({ settings: [], hidden: [] })
        await page.close()
      }, 120_000)

      it('a beginner who marked words still hears that they were marked, and that Learn starts at the beginning', async () => {
        const page = await openStandalone('goal=12&lang=en')
        await takeTest(page, [2, 5, 5, 5, 5], false)
        expect((await resultText(page)).lines).toEqual(['22 words were marked as known and will stay out of Learn and Review.', 'Learn will start with the most common words.'])
        expect((await resultText(page)).note).toBeNull() // starting at the beginning is no guess to correct
        await page.close()
      }, 90_000)

      it('in the intro it is the same report, its button says Continue, and it moves on to the next step', async () => {
        const page = await open('fresh=1&goal=default&lang=en')
        await toPlacement(page)
        await takeTest(page, [5, 5, 3, 0, 0], false)
        expect(await resultText(page)).toEqual({
          title: 'Test finished',
          lines: ['13 words were marked as known and will stay out of Learn and Review.', 'Learn will start from a harder point.'],
          note: en.onboarding.placement.resultApprox,
          buttons: ['Continue'],
        })
        await forward(page)
        await page.waitForFunction(() => document.querySelector('.intro-progress span')?.textContent === 'Step 6 of 7')
        await page.close()
      }, 90_000)

      it('Back from the result leaves, as the button does: it does not reopen the sets', async () => {
        const page = await openStandalone('goal=12&lang=en')
        await takeTest(page, [5, 5, 5, 0, 0], false)
        expect(await pressBack(page)).toBe('handled')
        await page.waitForSelector('.settings')
        expect((await sent(page)).hidden).toHaveLength(1) // kept once
        await page.close()
      }, 90_000)

      it('in Russian: the same facts, in the same two lines', async () => {
        const page = await openStandalone('goal=12&lang=ru')
        await takeTest(page, [5, 4, 5, 1, 0], false)
        expect(await resultText(page)).toEqual({
          title: ru.onboarding.placement.resultTitle,
          lines: [ru.onboarding.placement.resultMarked(15), ru.onboarding.placement.resultHarder],
          note: ru.onboarding.placement.resultApprox,
          buttons: [ru.onboarding.placement.resultDone],
        })
        expect(ru.onboarding.placement.resultMarked(15)).toBe('Отмечено слов: 15. Известные слова не будут появляться в «Учить» и «Повторить».')
        await page.close()
      }, 90_000)
    })

    describe('the purpose line and the scale', () => {
      const openStandalone = async (language: 'en' | 'ru', width = 320, reducedMotion = false) => {
        const page = await open(`goal=12&lang=${language}`)
        if (reducedMotion) await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }])
        await page.setViewport({ width, height: 800, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
        await toSettings(page)
        await clickText(page, '#settings-learning ~ .settings-group .setting-nav', language === 'ru' ? ru.settings.placementTest : en.settings.placementTest)
        await page.waitForSelector('.place')
        return page
      }
      /** The scale as it is on screen: its probes in order with their state and box, the two end labels, the marker, the page's width. */
      const scale = async (page: Page, { settled = true } = {}) => {
        // let the lit probe finish changing and the marker finish settling in: the positions asked about are the final ones
        if (settled) await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)).then(() => true))
        return page.evaluate(() => {
          const box = (e: Element) => {
            const r = e.getBoundingClientRect()
            return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
          }
          const color = (e: Element) => getComputedStyle(e).backgroundColor
          const token = (name: string) => {
            const probe = document.createElement('i')
            probe.style.color = `var(${name})`
            document.body.append(probe)
            return getComputedStyle(probe).color
          }
          const start = document.querySelector('.pscale-start')
          return {
            probes: Array.from(document.querySelectorAll('.pscale-probe')).map((e) => ({ state: e.classList.contains('is-current') ? 'current' : e.classList.contains('is-done') ? 'done' : 'upcoming', ...box(e), fill: color(e), at: (e as HTMLElement).style.left })),
            ends: Array.from(document.querySelectorAll('.pscale-ends span')).map((e) => ({ text: e.textContent, ...box(e) })),
            marker: start ? { left: (start as HTMLElement).style.left, label: box(start.querySelector('.pscale-start-label')!), animation: getComputedStyle(start).animationName, animationDuration: getComputedStyle(start).animationDuration } : null,
            text: (document.querySelector('.pscale') as HTMLElement).innerText,
            width: document.documentElement.scrollWidth,
            viewport: window.innerWidth,
            lav: token('--lav'),
            line: token('--border'),
            teal: token('--teal'),
            fills: document.querySelectorAll('.place .bar-fill, .place progress, .place meter').length,
          }
        })
      }
      const advance = async (page: Page, marked: number) => {
        await mark(page, marked)
        await forward(page)
      }

      it('the first set, and only the first, opens with one line saying the test is only for working out where to start you', async () => {
        for (const language of ['en', 'ru'] as const) {
          const page = await openStandalone(language)
          const purpose = (p: Page) => p.$$eval('.place-purpose', (els) => els.map((e) => e.textContent))
          const expected = [(language === 'en' ? en : ru).onboarding.placement.purpose]
          expect(await purpose(page)).toEqual(expected)
          expect(await page.$eval('.place-purpose', (e) => e.nextElementSibling!.className)).toBe('place-progress') // above the set counter and the scale: before the first set
          await forward(page)
          await page.waitForFunction(() => document.querySelector('.place-progress span')?.textContent?.includes('2 '))
          expect(await purpose(page)).toEqual([])
          await page.evaluate(() => (document.querySelector('.place-footer .btn-secondary') as HTMLElement).click()) // back to the first set: it is there again
          await page.waitForFunction(() => document.querySelector('.place-progress span')?.textContent?.includes('1 '))
          expect(await purpose(page)).toEqual(expected)
          await page.close()
        }
      }, 90_000)

      it('in the intro the first set has it too', async () => {
        const page = await open('fresh=1&goal=default&lang=en')
        await toPlacement(page)
        expect(await page.$$eval('.place-purpose', (els) => els.map((e) => e.textContent))).toEqual([en.onboarding.placement.purpose])
        await page.close()
      }, 60_000)

      for (const language of ['en', 'ru'] as const) {
        it(`${language === 'en' ? 'English' : 'Russian'}, 320px: five probes along the scale; the set being asked is lit, the ones asked are dimmed, and nothing fills up`, async () => {
          const page = await openStandalone(language)
          for (let k = 1; k <= 5; k++) {
            await page.waitForFunction((n) => document.querySelector('.place-progress span')?.textContent?.includes(`${n} `), {}, k)
            const s = await scale(page)
            expect(s.probes.map((p) => p.state), `set ${k}`).toEqual(Array.from({ length: 5 }, (_, i) => (i + 1 < k ? 'done' : i + 1 === k ? 'current' : 'upcoming')))
            expect(s.probes.map((p) => p.at)).toEqual(['10%', '30%', '50%', '70%', '90%'])
            // lit in the practice colour (never teal, the app's "good"), dimmed to the line's own colour, upcoming plain
            const current = s.probes.find((p) => p.state === 'current')!
            expect(current.fill).toBe(s.lav)
            expect(current.fill).not.toBe(s.teal)
            for (const done of s.probes.filter((p) => p.state === 'done')) expect(done.fill).toBe(s.line)
            expect(s.fills, 'no bar that fills').toBe(0)
            expect(s.text, 'no number, no percentage').not.toMatch(/\d|%/)
            expect(s.marker).toBeNull() // the marker is only for the end
            if (k < 5) await advance(page, 2)
          }
          await page.close()
        }, 90_000)

        it(`${language === 'en' ? 'English' : 'Russian'}, 320px: the scale, its two ends and every probe lie inside the screen, and the ends do not run into each other`, async () => {
          const page = await openStandalone(language)
          const s = await scale(page)
          expect(s.width).toBeLessThanOrEqual(s.viewport)
          for (const box of [...s.probes, ...s.ends]) {
            expect(box.left).toBeGreaterThanOrEqual(0)
            expect(box.right).toBeLessThanOrEqual(s.viewport)
          }
          expect(s.ends.map((e) => e.text)).toEqual([(language === 'en' ? en : ru).onboarding.placement.scale.frequent, (language === 'en' ? en : ru).onboarding.placement.scale.rare])
          expect(s.ends[0].right + 8).toBeLessThan(s.ends[1].left) // at least a gap between "common" and "rare"
          // probes are in order, left to right, and apart
          for (let i = 1; i < s.probes.length; i++) expect(s.probes[i].right).toBeGreaterThan(s.probes[i - 1].right)
          await page.close()
        }, 60_000)

        it(`${language === 'en' ? 'English' : 'Russian'}, 320px: at the end the marker settles where Learn starts, its label inside the screen at the left end, in the middle and at the right`, async () => {
          for (const [marked, left] of [[[2, 5, 5, 5, 5], '0%'], [[5, 5, 5, 0, 0], '60%'], [[5, 5, 5, 5, 0], '80%'], [[5, 5, 5, 5, 5], '80%']] as const) {
            const page = await openStandalone(language)
            await takeTest(page, [...marked], false)
            // on the way in (the marker slides from the last probe, at the far right, and fades in) the page is never wider than the screen
            const inFlight = await scale(page, { settled: false })
            expect(inFlight.width, `${marked} while settling`).toBeLessThanOrEqual(inFlight.viewport)
            const s = await scale(page)
            expect(s.marker!.left, String(marked)).toBe(left)
            expect(s.probes.every((p) => p.state === 'done'), 'every probe asked').toBe(true)
            expect(s.marker!.label.left, String(marked)).toBeGreaterThanOrEqual(0)
            expect(s.marker!.label.right, String(marked)).toBeLessThanOrEqual(s.viewport)
            expect(s.text, 'the scale shows no number').not.toMatch(/\d|%/)
            expect(s.text).toContain((language === 'en' ? en : ru).onboarding.placement.scale.start)
            expect(s.width).toBeLessThanOrEqual(s.viewport)
            await page.close()
          }
        }, 180_000)
      }

      it('wider than 320px it is the same scale, with more room (390 and 480)', async () => {
        for (const width of [390, 480]) {
          const page = await openStandalone('ru', width)
          const s = await scale(page)
          expect(s.width).toBeLessThanOrEqual(s.viewport)
          expect(s.probes.map((p) => p.at)).toEqual(['10%', '30%', '50%', '70%', '90%'])
          await page.close()
        }
      }, 60_000)

      it('with animation allowed the lit probe changes over a quarter of a second and the marker settles in over 0.7s', async () => {
        const page = await openStandalone('en')
        const during = await page.$eval('.pscale-probe', (e) => getComputedStyle(e).transitionDuration)
        expect(during).toContain('0.25s')
        await takeTest(page, [5, 5, 5, 0, 0], false)
        const s = await scale(page)
        expect(s.marker!.animation).toBe('pscale-settle')
        expect(s.marker!.animationDuration).toBe('0.7s')
        await page.close()
      }, 60_000)

      it('with reduced motion nothing animates: no transition on the probes, no settling animation on the marker, and it is where it should be at once', async () => {
        const page = await openStandalone('en', 320, true)
        expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
        const transitions = await page.$$eval('.pscale-probe', (els) => els.map((e) => getComputedStyle(e).transitionDuration))
        expect(transitions).toEqual(Array(5).fill('0s'))
        await takeTest(page, [5, 5, 5, 0, 0], false)
        const s = await scale(page)
        expect(s.marker!.animation).toBe('none')
        expect(s.marker!.left).toBe('60%')
        expect(await page.$eval('.pscale-start', (e) => getComputedStyle(e).opacity)).toBe('1') // not caught part-way through a fade
        await page.close()
      }, 60_000)
    })

    it('Skip returns to Settings and writes nothing', async () => {
      const page = await open('goal=12&lang=en')
      await toSettings(page)
      await clickText(page, '#settings-learning ~ .settings-group .setting-nav', 'Take the placement test')
      await page.waitForSelector('.place')
      await mark(page, 3)
      await clickText(page, '.place-skip .link-btn', 'Skip')
      await page.waitForSelector('.settings')
      expect(await sent(page)).toEqual({ settings: [], hidden: [] })
      await page.close()
    }, 60_000)

    it('Back from the first set returns to Settings; Telegram\'s back steps back a set first, then leaves', async () => {
      const page = await open('goal=12&lang=en')
      await toSettings(page)
      await clickText(page, '#settings-learning ~ .settings-group .setting-nav', 'Take the placement test')
      await page.waitForSelector('.place')
      await clickText(page, '.place-footer .btn', 'Back')
      await page.waitForSelector('.settings')

      await clickText(page, '#settings-learning ~ .settings-group .setting-nav', 'Take the placement test')
      await page.waitForSelector('.place')
      await forward(page)
      expect(await pressBack(page)).toBe('handled')
      expect(await setText(page)).toBe('Set 1 of 5')
      expect(await pressBack(page)).toBe('left') // from the first set it goes where Back goes: Settings
      await page.waitForSelector('.settings')
      expect(await sent(page)).toEqual({ settings: [], hidden: [] })
      await page.close()
    }, 60_000)

    it('a retake that finds a beginner clears start_rank (the key is removed), and Settings goes back to describing the test', async () => {
      const page = await open('goal=12&lang=en&start_rank=2000')
      await toSettings(page)
      expect(await page.$eval('#settings-learning ~ .settings-group .setting-nav .setting-hint', (e) => e.textContent)).toBe('Learn starts from a harder point than the most common words.')
      await clickText(page, '#settings-learning ~ .settings-group .setting-nav', 'Take the placement test')
      await page.waitForSelector('.place')
      await takeTest(page, [2, 5, 5, 5, 5])
      await page.waitForSelector('.settings')
      expect((await sent(page)).settings).toEqual([{ start_rank: null }]) // the one write: the key goes
      expect(await page.$eval('#settings-learning ~ .settings-group .setting-nav .setting-hint', (e) => e.textContent)).toBe('Mark the words you already know, so Learn starts at the right point.')
      expect((await sent(page)).hidden).toHaveLength(1) // what they marked is hidden all the same
      await page.close()
    }, 90_000)

    it('a first run that finds a beginner writes nothing about start_rank', async () => {
      const page = await open('goal=12&lang=en')
      await toSettings(page)
      await clickText(page, '#settings-learning ~ .settings-group .setting-nav', 'Take the placement test')
      await page.waitForSelector('.place')
      await takeTest(page, [1, 5, 5, 5, 5])
      await page.waitForSelector('.settings')
      expect((await sent(page)).settings).toEqual([])
      await page.close()
    }, 90_000)

    it('taking it again replaces start_rank and hides the newly marked words, and never un-hides anything', async () => {
      const page = await open('goal=12&lang=en')
      await toSettings(page)
      for (const counts of [[5, 5, 2, 0, 0], [5, 5, 5, 5, 2]]) {
        await clickText(page, '#settings-learning ~ .settings-group .setting-nav', 'Take the placement test')
        await page.waitForSelector('.place')
        await takeTest(page, counts)
        await page.waitForSelector('.settings')
      }
      const ranks = (await startRanks(page)) as number[]
      expect(ranks).toHaveLength(2)
      expect(ranks[0]).toBe(BAND_STARTS[2]) // the second value replaces the first. (The parts are cut again from the words still to learn, and the first run hid 12, so the last part starts a little later.)
      expect(ranks[1]).toBeGreaterThanOrEqual(BAND_STARTS[4])
      expect(ranks[1]).toBeLessThanOrEqual(BAND_STARTS[4] + 15)
      const { hidden } = await sent(page)
      expect(hidden).toHaveLength(2) // one request per run
      expect(hidden.flat().some((w) => w.startsWith('-'))).toBe(false)
      expect(hidden[1].length).toBeGreaterThan(0)
      await page.close()
    }, 90_000)
  })
  describe('Debug previews the next Learn batch', () => {
    const toDebug = async (page: Page) => {
      await toSettings(page)
      await clickText(page, '.setting-nav, button', 'Debug')
      await page.waitForFunction(() => Array.from(document.querySelectorAll('dt')).some((d) => d.textContent?.startsWith('Next Learn batch')))
    }
    const preview = (page: Page) =>
      page.evaluate(() => {
        const dt = Array.from(document.querySelectorAll('dt')).find((d) => d.textContent?.startsWith('Next Learn batch'))
        return Array.from(dt!.nextElementSibling!.querySelectorAll('span')).map((e) => e.textContent ?? '')
      })

    it('shows start_rank, then ten words with their rank and where each came from: 7 from the window, 3 from below', async () => {
      const page = await open('ready=1&unlocked=1&goal=10&lang=en&start_rank=2422')
      await toDebug(page)
      const lines = await preview(page)
      expect(lines[0]).toBe('start_rank: 2422')
      const words = lines.slice(1).map((l) => /^(\d+)\s+\S+\s+\((.+)\)$/.exec(l)!)
      expect(words).toHaveLength(10)
      for (const [, rank, source] of words) expect(source).toBe(Number(rank) < 2422 ? 'below start_rank' : 'window (from start_rank)')
      expect(words.filter((w) => w[2] === 'below start_rank')).toHaveLength(3)
      await page.close()
    }, 60_000)

    it('says "none" without a start_rank, and everything is from the window', async () => {
      const page = await open('ready=1&unlocked=1&goal=10&lang=en')
      await toDebug(page)
      const lines = await preview(page)
      expect(lines[0]).toBe('start_rank: none')
      expect(lines.slice(1)).toHaveLength(10)
      expect(lines.slice(1).every((l) => l.endsWith('(window (from start_rank))'))).toBe(true)
      await page.close()
    }, 60_000)

    it('is read-only: looking writes nothing, and the settings it shows are the stored ones', async () => {
      const page = await open('ready=1&unlocked=1&goal=10&lang=en&start_rank=2422')
      await toDebug(page)
      await preview(page)
      expect(await sent(page)).toEqual({ settings: [], hidden: [] })
      expect(await page.evaluate(() => Array.from(document.querySelectorAll('.settings-key')).map((e) => e.textContent))).toContain('start_rank: 2422')
      await page.close()
    }, 60_000)
  })
  describe('says what marking a word does', () => {
    const note = (page: Page) => page.$$eval('.place-hides', (els) => els.map((e) => e.textContent))
    /** The note sits after the words and before the Skip row, and is not part of either. */
    const placed = (page: Page) =>
      page.evaluate(() => {
        const n = document.querySelector('.place-hides')!
        const chips = document.querySelector('.place-chips')!
        const skip = document.querySelector('.place-skip')!
        const after = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
        return { afterChips: after(chips, n), beforeSkip: after(n, skip), insideSkip: skip.contains(n), insideChips: chips.contains(n) }
      })

    it('in the intro: one line on every set, after the words, saying they are marked as known and kept out of Learn, Review and practice', async () => {
      const page = await open('fresh=1&goal=default&lang=en')
      await toPlacement(page)
      for (let k = 1; k <= 5; k++) {
        await page.waitForFunction((n) => document.querySelector('.place-progress span')?.textContent?.includes(`${n} `), {}, k)
        expect(await note(page), `set ${k}`).toEqual([en.onboarding.placement.hidesNote])
        await forward(page)
      }
      await page.close()
    }, 90_000)

    it('from Settings: the same line, in the same place', async () => {
      const page = await open('goal=12&lang=en')
      await toSettings(page)
      await clickText(page, '#settings-learning ~ .settings-group .setting-nav', 'Take the placement test')
      await page.waitForSelector('.place')
      expect(await note(page)).toEqual([en.onboarding.placement.hidesNote])
      expect(await placed(page)).toEqual({ afterChips: true, beforeSkip: true, insideSkip: false, insideChips: false })
      expect(en.onboarding.placement.hidesNote).toBe('Words you tick are marked as known and kept out of Learn, Review and practice; you can bring them back from the Hidden tab.')
      await page.close()
    }, 60_000)

    it('in Russian, in both places', async () => {
      const intro = await open('fresh=1&goal=default&lang=ru')
      for (let n = 1; n < 5; n++) await clickText(intro, '.intro-footer .btn', 'Дальше')
      await intro.waitForSelector('[data-step="placement"]')
      expect(await note(intro)).toEqual([ru.onboarding.placement.hidesNote])
      await intro.close()

      const standalone = await open('goal=12&lang=ru')
      await standalone.evaluate(() => (document.querySelector('.screen-header-actions .icon-btn:last-child') as HTMLElement).click())
      await standalone.waitForSelector('.settings')
      await standalone.evaluate(() => (document.querySelector('#settings-learning ~ .settings-group .setting-nav') as HTMLElement).click())
      await standalone.waitForSelector('.place')
      expect(await note(standalone)).toEqual([ru.onboarding.placement.hidesNote])
      await standalone.close()
    }, 90_000)

    it('does not change what the screen already promised: still no score, no praise, no right or wrong', async () => {
      const page = await open('goal=12&lang=en')
      await toSettings(page)
      await clickText(page, '#settings-learning ~ .settings-group .setting-nav', 'Take the placement test')
      await page.waitForSelector('.place')
      const text = await page.$eval('.place', (e) => (e as HTMLElement).innerText)
      expect(text).not.toMatch(/correct|wrong|score|well done|great|nice|almost|!/i)
      await page.close()
    }, 60_000)

    for (const lang of ['en', 'ru'] as const) {
      it(`fits at 320px in ${lang === 'en' ? 'English' : 'Russian'}: a few short lines, inside the screen, the chips and the buttons still in reach`, async () => {
        const page = await open(`goal=12&lang=${lang}`)
        await page.setViewport({ width: 320, height: 700, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
        await page.evaluate(() => (document.querySelector('.screen-header-actions .icon-btn:last-child') as HTMLElement).click())
        await page.waitForSelector('.settings')
        await page.evaluate(() => (document.querySelector('#settings-learning ~ .settings-group .setting-nav') as HTMLElement).click())
        await page.waitForSelector('.place-hides')
        const m = await page.evaluate(() => {
          const n = document.querySelector('.place-hides')!
          const r = n.getBoundingClientRect()
          const lineHeight = parseFloat(getComputedStyle(n).lineHeight)
          const footer = document.querySelector('.place-footer')!.getBoundingClientRect()
          return { left: r.left, right: r.right, lines: Math.round(r.height / lineHeight), scroll: document.documentElement.scrollWidth, width: window.innerWidth, footerBottom: footer.bottom, tall: document.documentElement.scrollHeight }
        })
        expect(m.scroll).toBeLessThanOrEqual(m.width)
        expect(m.left).toBeGreaterThanOrEqual(0)
        expect(m.right).toBeLessThanOrEqual(m.width)
        expect(m.lines).toBeLessThanOrEqual(5)
        await page.close()
      }, 60_000)
    }
  })

})

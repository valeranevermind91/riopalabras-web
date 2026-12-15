import { existsSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Browser, Page } from 'puppeteer-core'
import { createServer, type ViteDevServer } from 'vite'
import { closeBrowser, closeServer, launchBrowser } from '../testing/browser'
import { setLanguage } from './language'
import { en } from '../strings'
import { ru } from '../strings.ru'

/**
 * Review's session limit in a real browser (src/testing/reviewHarness.tsx: the real Home and Review screens over a word list that changes as words
 * are rated): a long backlog is worked through in sessions of 20, the most overdue words first, shuffled; the end of a session says how many are still
 * due and offers "Continue"; the Home tile keeps showing the real total. Needs a Chrome or Chromium; skipped without one (CHROME_PATH).
 */
const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && existsSync(p))

describe.skipIf(!CHROME)('the Review session limit', () => {
  let server: ViteDevServer
  let browser: Browser
  let base: string

  beforeAll(async () => {
    server = await createServer({ configFile: 'vite.config.ts', logLevel: 'error', server: { host: '127.0.0.1', port: 5251, strictPort: false } })
    await server.listen()
    base = server.resolvedUrls!.local[0].replace(/\/$/, '')
    browser = await launchBrowser(CHROME)
  }, 60_000)

  afterAll(async () => {
    await closeBrowser(browser)
    await closeServer(server)
  })

  async function open(query: string, language?: 'ru') {
    const page = await (await browser.createBrowserContext()).newPage()
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    await page.setViewport({ width: 390, height: 760, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    if (language) await page.evaluateOnNewDocument((code) => localStorage.setItem('riopalabras.language.v1', code), language)
    await page.goto(`${base}/src/testing/reviewHarness.html?${query}`, { waitUntil: 'networkidle0' })
    await page.waitForSelector('[data-tile="review"]')
    return page
  }

  const tile = (page: Page) => page.$eval('[data-tile="review"] .tile-count', (e) => Number(e.textContent))
  /** The line under the Review label: "of 50" once more than one session is due, and what the tile is for otherwise. */
  const tileSub = (page: Page) => page.$eval('[data-tile="review"] .tile-sub', (e) => e.textContent)
  const counter = (page: Page) => page.$eval('.review-count', (e) => e.textContent ?? '')
  const headword = (page: Page) => page.$eval('.flip-front .wc-headword', (e) => e.textContent ?? '')
  const postBatch = (page: Page) => page.$eval('.post-batch', (e) => ({ title: e.querySelector('h2')!.textContent, subtitle: e.querySelector('.subtitle')!.textContent, buttons: Array.from(e.querySelectorAll('button')).map((b) => b.textContent?.trim()) }))

  /** Reveals the card and rates it (a word that is back has one button, whatever `tone` says); resolves once the next card (or the end screen) is up. */
  async function rate(page: Page, tone: 'again' | 'hard' | 'good' | 'easy' = 'good') {
    const before = await counter(page)
    await page.click('.flip')
    await page.waitForSelector('.rating:not(.is-hidden)')
    await page.click((await page.$('.return-actions')) ? '.return-actions .btn-primary' : `.rate-${tone}`)
    await page.waitForFunction((b) => !document.querySelector('.review-count') || document.querySelector('.review-count')!.textContent !== b, { timeout: 10_000 }, before)
  }
  /** Works through a session with `tone`, returning the words in the order they were shown (a re-queued word shows again), until the end screen. */
  async function playSession(page: Page, tone: 'again' | 'hard' | 'good' | 'easy' = 'good') {
    const shown: string[] = []
    while (await page.$('.review-count')) {
      shown.push(await headword(page))
      await rate(page, tone)
    }
    await page.waitForSelector('.post-batch')
    return shown
  }
  const number = (esWord: string) => Number(esWord.replace('vieja', ''))
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `vieja${from + i}`)

  it('a backlog of 50 is worked through in sessions of 20, 20 and 10, the most overdue first; the tile shows the next portion, and out of how many', async () => {
    const page = await open('due=50')
    expect(await tile(page)).toBe(20) // one session's portion, not the 50
    expect(await tileSub(page)).toBe('of 50')

    await page.click('[data-tile="review"]')
    await page.waitForSelector('.flip')
    expect(await counter(page)).toBe('1 / 20')
    const first = await playSession(page)
    expect(first).toHaveLength(20)
    expect([...first].sort()).toEqual(range(31, 50).sort()) // the 20 most overdue (vieja50 has waited longest)
    // shuffled for presentation: not in order of overdue-ness, in either direction
    const sorted = [...first].sort((a, b) => number(b) - number(a))
    expect(first).not.toEqual(sorted)
    expect(first).not.toEqual([...sorted].reverse())

    // the end of a session with more due: how many are left, Continue, and the way home
    expect(await postBatch(page)).toEqual({ title: 'Session complete', subtitle: '30 words are still due.', buttons: ['Continue', 'Back to home'] })
    await page.evaluate(() => (Array.from(document.querySelectorAll('.post-batch button')).find((b) => b.textContent?.trim() === 'Back to home') as HTMLElement).click())
    await page.waitForSelector('[data-tile="review"]')
    expect(await tile(page)).toBe(20) // 30 are left: the next portion is 20 again
    expect(await tileSub(page)).toBe('of 30')

    await page.click('[data-tile="review"]')
    await page.waitForSelector('.flip')
    expect(await counter(page)).toBe('1 / 20')
    const second = await playSession(page)
    expect([...second].sort()).toEqual(range(11, 30).sort())
    expect((await postBatch(page)).subtitle).toBe('10 words are still due.')

    // Continue starts the next session at once, of what is left
    await page.evaluate(() => (Array.from(document.querySelectorAll('.post-batch button')).find((b) => b.textContent?.trim() === 'Continue') as HTMLElement).click())
    await page.waitForSelector('.flip')
    expect(await counter(page)).toBe('1 / 10')
    const third = await playSession(page)
    expect([...third].sort()).toEqual(range(1, 10).sort())

    // nothing left: the existing screen, unchanged
    expect(await postBatch(page)).toEqual({ title: en.review.allCaughtUp, subtitle: en.review.allCaughtUpSubtitle, buttons: [en.common.backToHome, en.review.refresh] })
    await page.close()
  }, 180_000)

  it('the end-of-session screen in Russian', async () => {
    const page = await open('due=25', 'ru')
    await page.click('[data-tile="review"]')
    await page.waitForSelector('.flip')
    expect(await counter(page)).toBe('1 / 20')
    await playSession(page)
    setLanguage('ru') // the plural form follows the language of the process, as it does in the page
    try {
      expect(await postBatch(page)).toEqual({ title: ru.review.sessionDone, subtitle: ru.review.sessionLeft(5), buttons: [ru.review.continue, ru.common.backToHome] })
      expect(ru.review.sessionDone).toBe('Занятие завершено')
      expect(ru.review.sessionLeft(5)).toBe('Осталось повторить: 5 слов.')
      expect(ru.review.sessionLeft(1)).toBe('Осталось повторить: 1 слово.')
      expect(ru.review.sessionLeft(2)).toBe('Осталось повторить: 2 слова.')
      expect(ru.review.continue).toBe('Продолжить')
    } finally {
      setLanguage('en')
    }
    await page.close()
  }, 120_000)

  describe('a word that is back after «Снова»', () => {
    const reveal = async (page: Page) => {
      await page.click('.flip')
      await page.waitForSelector('.rating:not(.is-hidden)')
    }
    const returned = (page: Page) =>
      page.$eval('.rating', (e) => ({ line: e.querySelector('.rating-recheck')!.textContent, buttons: Array.from(e.querySelectorAll('button'), (b) => b.textContent) }))
    const sent = (page: Page) => page.evaluate(() => (window as never as { __sent: { progress: string[]; hidden: string[] } }).__sent)
    async function backAfterAgain(query: string, language?: 'ru') {
      const page = await open(query, language)
      await page.click('[data-tile="review"]')
      await page.waitForSelector('.flip')
      const word = await headword(page)
      await rate(page, 'again')
      return { page, word }
    }

    it('comes back once, with one button and a link to hide it; «Понятно» ends it', async () => {
      const { page } = await backAfterAgain('due=1', 'ru')
      await page.setViewport({ width: 320, height: 568, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
      expect(await counter(page)).toBe('2 / 2')
      await reveal(page)
      expect(await returned(page)).toEqual({ line: 'Это слово вы уже отметили как незнакомое. Оно вернется завтра.', buttons: ['Понятно', 'Скрыть это слово'] })
      expect(await page.$('.hint-bubble'), 'the bubbles are about the four buttons').toBeNull()
      expect(await page.$('.rating-guide')).toBeNull()
      // fits the smallest screen: nothing scrolls sideways, both buttons inside it, and the card still has room
      const box = await page.evaluate(() => ({
        wide: document.documentElement.scrollWidth,
        bottom: Math.max(...Array.from(document.querySelectorAll('.rating button'), (e) => e.getBoundingClientRect().bottom)),
        card: document.querySelector('.review-slot')!.getBoundingClientRect().height,
      }))
      expect(box.wide).toBe(320)
      expect(box.bottom).toBeLessThanOrEqual(568)
      expect(box.card).toBeGreaterThan(250)
      await page.click('.return-actions .btn-primary')
      await page.waitForSelector('.post-batch')
      expect((await sent(page)).progress).toEqual(['vieja1', 'vieja1']) // the Again, then tomorrow
      await page.close()
    }, 120_000)

    it('«Скрыть это слово» hides it and offers Undo, which brings it back as a kept word', async () => {
      const { page } = await backAfterAgain('due=1')
      await reveal(page)
      await page.click('.return-actions .known-btn')
      await page.waitForSelector('.post-batch')
      expect((await postBatch(page)).title).toBe(en.review.allCaughtUp)
      expect(await page.$eval('.learn-undo span', (e) => e.textContent)).toBe(en.learn.wordHidden('vieja1'))
      expect(await sent(page)).toMatchObject({ progress: ['vieja1'], hidden: ['vieja1:true'] })
      await page.click('.learn-undo button')
      await page.waitForFunction(() => !document.querySelector('.learn-undo'))
      expect(await sent(page)).toMatchObject({ progress: ['vieja1', 'vieja1'], hidden: ['vieja1:true', 'vieja1:false'] })
      expect((await postBatch(page)).title).toBe(en.review.allCaughtUp)
      await page.close()
    }, 120_000)

    it('the Undo stays by the next card, and the card after a kept word has four buttons again', async () => {
      const { page } = await backAfterAgain('due=2')
      await rate(page, 'again')
      await reveal(page)
      await page.click('.return-actions .known-btn')
      await page.waitForFunction(() => document.querySelector('.review-count')?.textContent === '4 / 4')
      expect(await page.$('.learn-undo')).not.toBeNull()
      await reveal(page)
      await page.click('.return-actions .btn-primary')
      await page.waitForSelector('.post-batch')
      await page.close()
    }, 120_000)

    it('forgotten for the fourth time: asks whether to keep it, and «Убрать» hides it', async () => {
      const { page } = await backAfterAgain('due=1&forgot=vieja1:3', 'ru')
      await reveal(page)
      expect(await returned(page)).toEqual({ line: 'Это слово не запоминается уже 4 раза. Оставить его или убрать?', buttons: ['Оставить', 'Убрать'] })
      await page.click('.return-actions .btn-secondary')
      await page.waitForSelector('.post-batch')
      expect((await sent(page)).hidden).toEqual(['vieja1:true'])
      await page.close()
    }, 120_000)

    it('«Оставить» is «Понятно»: tomorrow, nothing hidden', async () => {
      const { page } = await backAfterAgain('due=1&forgot=vieja1:6')
      await reveal(page)
      expect(await returned(page)).toEqual({ line: 'This word keeps slipping: 7 times now. Keep it or remove it?', buttons: ['Keep', 'Remove'] })
      await page.click('.return-actions .btn-primary')
      await page.waitForSelector('.post-batch')
      expect(await sent(page)).toMatchObject({ progress: ['vieja1', 'vieja1'], hidden: [] })
      await page.close()
    }, 120_000)

    it('a third lapse is not asked about yet', async () => {
      const { page } = await backAfterAgain('due=1&forgot=vieja1:2')
      await reveal(page)
      expect((await returned(page)).buttons).toEqual(['Got it', 'Hide this word'])
      await page.close()
    }, 120_000)
  })

  it('a backlog of fewer than 20 behaves as it always did: every due word, then "All caught up"', async () => {
    const page = await open('due=12')
    expect(await tile(page)).toBe(12)
    await page.click('[data-tile="review"]')
    await page.waitForSelector('.flip')
    expect(await counter(page)).toBe('1 / 12')
    const shown = await playSession(page)
    expect([...shown].sort()).toEqual(range(1, 12).sort())
    expect(await page.$eval('.post-batch h2', (e) => e.textContent)).toBe(en.review.allCaughtUp) // no "Continue" screen
    expect(await page.$$eval('.post-batch button', (els) => els.map((e) => e.textContent?.trim()))).toEqual([en.common.backToHome, en.review.refresh])
    await page.close()
  }, 120_000)

  it('rating Again over and over ends at 40 cards, and says nothing about a ceiling; the words left over are still due', async () => {
    const page = await open('due=30')
    await page.click('[data-tile="review"]')
    await page.waitForSelector('.flip')
    expect(await counter(page)).toBe('1 / 20')
    const shown = await playSession(page, 'again')
    expect(shown).toHaveLength(40) // 20 words, each shown twice
    expect(new Set(shown).size).toBe(20)
    // the end screen says how many are still due (the 10 of the 30 that were never in the session), and nothing about 40
    const end = await postBatch(page)
    expect(end).toEqual({ title: 'Session complete', subtitle: '10 words are still due.', buttons: ['Continue', 'Back to home'] })
    expect(JSON.stringify(end)).not.toMatch(/40|limit|ceiling|maximum/i)
    await page.close()
  }, 180_000)

  it('a word rated Again on the last card comes back once: 21 / 21, and then the session ends', async () => {
    const page = await open('due=20')
    await page.click('[data-tile="review"]')
    await page.waitForSelector('.flip')
    for (let i = 0; i < 19; i++) await rate(page, 'good')
    const stuck = await headword(page)
    expect(await counter(page)).toBe('20 / 20')
    await rate(page, 'again')
    expect(await counter(page)).toBe('21 / 21')
    expect(await headword(page)).toBe(stuck) // the same word, once more
    await rate(page, 'again') // there is no Again on it: the one button
    await page.waitForSelector('.post-batch')
    expect(await page.$('.review-count')).toBeNull()
    await page.close()
  }, 120_000)

  it('rating Again on every card: the counter reads at most 40, in both numbers, from the first card to the last', async () => {
    const page = await open('due=30')
    await page.click('[data-tile="review"]')
    await page.waitForSelector('.flip')
    const counters: string[] = []
    while (await page.$('.review-count')) {
      counters.push(await counter(page))
      await rate(page, 'again')
    }
    await page.waitForSelector('.post-batch')
    const parsed = counters.map((c) => c.split(' / ').map(Number))
    expect(parsed.every(([n, m]) => n <= m && m <= 40)).toBe(true)
    expect(parsed[parsed.length - 1]).toEqual([40, 40]) // 20 words, each shown twice, and then it ends
    expect(parsed.map(([n]) => n)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1)) // one step at a time, never a card more than once
    await page.close()
  }, 180_000)

  it('Continue draws from what is due then: a word that came due during the last session is in the next one', async () => {
    const page = await open('due=25&soon=4')
    await page.click('[data-tile="review"]')
    await page.waitForSelector('.flip')
    const shown: string[] = []
    for (let i = 0; i < 19; i++) {
      shown.push(await headword(page))
      await rate(page)
    }
    await new Promise((resolve) => setTimeout(resolve, 4500)) // "pronta" comes due while the session is still on
    shown.push(await headword(page))
    await rate(page)
    await page.waitForSelector('.post-batch')
    expect(shown).not.toContain('pronta') // it was not due when the session was drawn
    expect((await postBatch(page)).subtitle).toBe('6 words are still due.') // the 5 left over and the one that came due
    await page.evaluate(() => (Array.from(document.querySelectorAll('.post-batch button')).find((b) => b.textContent?.trim() === 'Continue') as HTMLElement).click())
    await page.waitForSelector('.flip')
    expect(await counter(page)).toBe('1 / 6')
    const next = await playSession(page)
    expect([...next].sort()).toEqual([...range(1, 5), 'pronta'].sort())
    await page.close()
  }, 180_000)
  it('the end screen keeps its count true while it is on screen: a word that comes due there turns "All caught up" into "1 word is still due", and Continue finds that same word', async () => {
    const page = await open('due=1&soon=4')
    await page.click('[data-tile="review"]')
    await page.waitForSelector('.flip')
    await rate(page)
    await page.waitForSelector('.post-batch')
    expect(await postBatch(page)).toMatchObject({ title: 'All caught up!', buttons: ['Back to home', 'Refresh'] }) // nothing is due at the moment the session ends
    await page.waitForFunction(() => document.querySelector('.post-batch .subtitle')?.textContent === '1 word is still due.', { timeout: 10_000 }) // "pronta" comes due, with nobody touching the screen
    expect(await postBatch(page)).toMatchObject({ title: 'Session complete', subtitle: '1 word is still due.', buttons: ['Continue', 'Back to home'] })
    await page.evaluate(() => (Array.from(document.querySelectorAll('.post-batch button')).find((b) => b.textContent?.trim() === 'Continue') as HTMLElement).click())
    await page.waitForSelector('.flip')
    expect(await counter(page)).toBe('1 / 1')
    expect(await headword(page)).toBe('pronta') // what the count said is what Continue drew
    await page.close()
  }, 60_000)

  it('the end screen agrees with Refresh too: when the count says nothing is due, a Refresh finds nothing', async () => {
    const page = await open('due=1')
    await page.click('[data-tile="review"]')
    await page.waitForSelector('.flip')
    await rate(page)
    await page.waitForSelector('.post-batch')
    expect((await postBatch(page)).title).toBe('All caught up!')
    await page.evaluate(() => (Array.from(document.querySelectorAll('.post-batch button')).find((b) => b.textContent?.trim() === 'Refresh') as HTMLElement).click())
    await page.waitForSelector('.post-batch, .flip')
    expect(await page.$('.flip')).toBeNull()
    expect((await postBatch(page)).title).toBe('No cards to review')
    await page.close()
  }, 60_000)

  describe('what counts the day for the streak', () => {
    /** The streak row's words: the streak and, until the day counts, how far today is. */
    const statusWords = (page: Page) => page.$$eval('.streak > span:not(.streak-dots)', (els) => els.map((e) => e.textContent))
    const goHome = async (page: Page) => {
      await page.evaluate(() => (Array.from(document.querySelectorAll('.post-batch button')).find((b) => b.textContent?.trim() === 'Back to home') as HTMLElement).click())
      await page.waitForSelector('[data-tile="review"]')
    }
    const startReview = async (page: Page) => {
      await page.click('[data-tile="review"]')
      await page.waitForSelector('.flip')
    }

    it('Home starts the day at "0 / 10 today" next to the streak', async () => {
      const page = await open('due=9')
      expect(await statusWords(page)).toEqual(['4-day streak', '0 / 10 today'])
      await page.close()
    }, 120_000)

    it('a word rated Again and then Good is one card: nine words, ten ratings, nine cards, and the day has not counted', async () => {
      const page = await open('due=9')
      await startReview(page)
      await rate(page, 'again') // the first word, back at the end of the session
      const shown = await playSession(page, 'good')
      expect(shown).toHaveLength(9) // the other eight, then the word again
      await goHome(page)
      expect(await statusWords(page)).toEqual(['4-day streak', '9 / 10 today']) // nine cards: ten ratings, but one word twice
      await page.close()
    }, 180_000)

    it('ten different cards count the day: the streak goes up and the "today" words are gone', async () => {
      const page = await open('due=10')
      await startReview(page)
      await playSession(page)
      await goHome(page)
      expect(await statusWords(page)).toEqual(['5-day streak']) // written when the tenth was rated
      await page.close()
    }, 180_000)

    it('a light day counts: three due words and the goal already met is everything there was', async () => {
      const page = await open('due=3&met=1')
      expect(await statusWords(page)).toEqual(['4-day streak', '0 / 10 today'])
      await startReview(page)
      await playSession(page)
      await goHome(page)
      expect(await statusWords(page)).toEqual(['5-day streak'])
      await page.close()
    }, 180_000)

    it('three due words and the goal NOT met is not a light day: 3 / 10 today', async () => {
      const page = await open('due=3')
      await startReview(page)
      await playSession(page)
      await goHome(page)
      expect(await statusWords(page)).toEqual(['4-day streak', '3 / 10 today'])
      await page.close()
    }, 180_000)
  })
  describe('the one-time bubbles on the rating buttons', () => {
    const bubble = (page: Page) => page.$$eval('.hint-bubble p', (els) => els.map((e) => e.textContent))
    const startReview = async (page: Page) => {
      await page.click('[data-tile="review"]')
      await page.waitForSelector('.flip')
    }
    it.each(['en', 'ru'] as const)('%s: the first answer shows what the buttons are for, the next card shows why words come back when they do, the third shows nothing; each is written as seen', async (language) => {
      const t = (language === 'en' ? en : ru).hints
      const page = await open('due=5', language === 'ru' ? 'ru' : undefined)
      await startReview(page)
      expect(await bubble(page)).toEqual([]) // nothing before the answer is up
      await page.click('.flip')
      await page.waitForSelector('.hint-bubble')
      expect(await bubble(page)).toEqual([t.reviewRating])
      await page.click('.rate-good') // any tap closes it, and the rating still happens
      await page.waitForFunction(() => document.querySelector('.review-count')?.textContent?.startsWith('2') === true)
      expect(await bubble(page)).toEqual([]) // the answer is not up yet
      await page.click('.flip')
      await page.waitForSelector('.hint-bubble')
      expect(await bubble(page)).toEqual([t.reviewSpacing])
      await page.click('.rate-good')
      await page.waitForFunction(() => document.querySelector('.review-count')?.textContent?.startsWith('3') === true)
      await page.click('.flip')
      await page.waitForSelector('.rating:not(.is-hidden) .rate-good')
      expect(await bubble(page)).toEqual([])
      const written = await page.evaluate(() => (window as never as { __sent: { settings: Record<string, unknown>[] } }).__sent.settings.filter((p) => 'hints_seen' in p).map((p) => p.hints_seen))
      expect(written.at(-1)).toEqual(['review-rating', 'review-spacing'])
      await page.close()
    }, 60_000)

    it('the bubble is above the buttons at 320 x 568, inside the screen, and does not stop the rating', async () => {
      const page = await open('due=5')
      await page.setViewport({ width: 320, height: 568, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
      await startReview(page)
      await page.click('.flip')
      await page.waitForSelector('.hint-bubble')
      const box = await page.evaluate(() => {
        const b = document.querySelector('.hint-bubble')!.getBoundingClientRect()
        const r = document.querySelector('.rate-row')!.getBoundingClientRect()
        return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, rowTop: r.top }
      })
      expect(box.left).toBeGreaterThanOrEqual(0)
      expect(box.right).toBeLessThanOrEqual(320)
      expect(box.top).toBeGreaterThanOrEqual(0)
      expect(box.bottom).toBeLessThanOrEqual(box.rowTop)
      await page.close()
    }, 60_000)
  })

  // The label under each rating button is one line at the smallest phone, whatever it says: the longest of each kind is put in every button and measured.
  it.each(['en', 'ru'] as const)('%s, 320 x 568: the longest "when it comes back" label of every kind fits one line inside its button', async (language) => {
    const page = await open('due=5', language === 'ru' ? 'ru' : undefined)
    await page.setViewport({ width: 320, height: 568, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await page.click('[data-tile="review"]')
    await page.waitForSelector('.flip')
    await page.click('.flip')
    await page.waitForSelector('.rating:not(.is-hidden) .rate-good')
    const w = (language === 'en' ? en : ru).interval.when
    const labels = [w.minutes(10), w.tomorrow, w.days(13), w.days(12), w.weeks(8), w.months(9)]
    const measured = await page.evaluate((all) => {
      const out: { label: string; lines: number; inside: boolean }[] = []
      for (const label of all) {
        for (const small of document.querySelectorAll<HTMLElement>('.rate-interval')) small.textContent = label
        for (const small of document.querySelectorAll<HTMLElement>('.rate-interval')) {
          const button = small.closest('button')!.getBoundingClientRect()
          const box = small.getBoundingClientRect()
          const range = document.createRange()
          range.selectNodeContents(small)
          out.push({ label, lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size, inside: box.left >= button.left - 0.5 && box.right <= button.right + 0.5 })
        }
      }
      return out
    }, labels)
    for (const m of measured) {
      expect(m.lines, m.label).toBe(1)
      expect(m.inside, m.label).toBe(true)
    }
    await page.close()
  }, 60_000)

  // The legend under the four rating buttons costs the card some height. At the smallest phone (320 x 568) it must still fit the screen: no scrolling, the card still tall enough to read.
  it.each(['en', 'ru'] as const)('%s, 320 x 568: the legend under the rating buttons fits in the screen, in two lines at most, and the card keeps its room', async (language) => {
    const page = await open('due=5', language === 'ru' ? 'ru' : undefined)
    await page.setViewport({ width: 320, height: 568, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await page.click('[data-tile="review"]')
    await page.waitForSelector('.flip')
    await page.click('.flip')
    await page.waitForSelector('.rating:not(.is-hidden) .rate-good')
    const seen = await page.evaluate(() => {
      const guide = document.querySelector('.rating-guide') as HTMLElement
      const range = document.createRange()
      range.selectNodeContents(guide)
      const box = guide.getBoundingClientRect()
      const row = document.querySelector('.rate-row')!.getBoundingClientRect()
      const card = () => (document.querySelector('.flip') as HTMLElement).getBoundingClientRect().height
      const withGuide = card()
      guide.style.display = 'none'
      const without = card()
      guide.style.display = ''
      return { text: guide.textContent, lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size, left: box.left, right: box.right, bottom: box.bottom, rowBottom: row.bottom, gap: box.top - row.bottom, withGuide, without, scrolls: document.documentElement.scrollHeight > window.innerHeight || document.documentElement.scrollWidth > window.innerWidth, cut: guide.scrollWidth > guide.clientWidth }
    })
    expect(seen.text).toBe(language === 'en' ? en.review.ratingGuide : ru.review.ratingGuide)
    expect(seen.lines).toBeLessThanOrEqual(2)
    expect(seen.left).toBeGreaterThanOrEqual(0)
    expect(seen.right).toBeLessThanOrEqual(320)
    expect(seen.cut).toBe(false)
    expect(seen.gap).toBeGreaterThanOrEqual(0) // under the buttons
    expect(seen.withGuide).toBeGreaterThanOrEqual(300) // measured 351px of card, against 392px without the legend
    expect(seen.without - seen.withGuide).toBeLessThanOrEqual(48) // two lines and a gap
    expect(seen.scrolls).toBe(false)
    await page.close()
  }, 60_000)

  describe('the line of advice on Home, at 320px, in both languages', () => {
    const states = [
      { name: 'reviewFirst', query: 'due=50', primary: 'review', en: 'Review first — 20 of 50 words today →', ru: 'Сначала повторение\u00a0— сегодня 20 из 50 слов →' },
      { name: 'reviewFirstOneSession', query: 'due=7', primary: 'review', en: 'Review first — 7 words are waiting →', ru: 'Сначала повторение\u00a0— ждут 7 слов →' },
      { name: 'learnNew', query: 'due=0&pool=30', primary: 'learn', en: 'Nothing to review — 10 new words ready', ru: 'Повторять нечего\u00a0— можно изучить 10 новых слов' },
      { name: 'allDoneToday', query: 'due=0&pool=30&met=1', primary: null, en: 'Today: 10 new words. Tomorrow: 10 new words.', ru: 'Сегодня: 10 новых слов. Завтра: 10 новых слов.' },
      { name: 'poolEmpty', query: 'due=0', primary: null, en: 'No new words left — add your own, or practise', ru: 'Новые слова закончились\u00a0— добавьте свои или потренируйтесь' },
      { name: 'allClear', query: 'due=0&met=1', primary: null, en: 'All caught up', ru: 'Всё повторено' },
    ] as const

    /** How the line and the tiles look right now: its text, whether it overflows or runs past the screen, how many lines it takes, and which tile is filled. */
    const look = (page: Page) =>
      page.evaluate(() => {
        const line = document.querySelector('.home-advice') as HTMLElement
        const rect = line.getBoundingClientRect()
        const lineHeight = parseFloat(getComputedStyle(line).lineHeight)
        const tiles = Array.from(document.querySelectorAll('.tile')) as HTMLElement[]
        const background = (t: HTMLElement) => getComputedStyle(t).backgroundColor
        return {
          text: line.textContent,
          overflows: line.scrollWidth > line.clientWidth,
          right: Math.round(rect.right),
          left: Math.round(rect.left),
          // the lines of text: the height of the card less its padding and border (the line is a card now)
          lines: Math.round((rect.height - parseFloat(getComputedStyle(line).paddingTop) - parseFloat(getComputedStyle(line).paddingBottom) - 2 * parseFloat(getComputedStyle(line).borderTopWidth)) / lineHeight),
          pageScrolls: document.documentElement.scrollWidth > window.innerWidth,
          primary: tiles.filter((t) => t.classList.contains('is-primary')).map((t) => t.dataset.tile),
          filled: tiles.filter((t) => background(t) === background(tiles.find((x) => x.classList.contains('is-primary')) ?? t) && t.classList.contains('is-primary')).length,
          learnReviewBackgrounds: ['learn', 'review'].map((id) => background(document.querySelector(`[data-tile="${id}"]`) as HTMLElement)),
          above: line.compareDocumentPosition(document.querySelector('.home-actions')!) & Node.DOCUMENT_POSITION_FOLLOWING ? true : false,
          below: document.querySelector('.home-status')!.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING ? true : false,
        }
      })

    for (const language of ['en', 'ru'] as const) {
      for (const state of states) {
        it(`${state.name} in ${language === 'en' ? 'English' : 'Russian'}: the line fits in 320px, is under the streak and above the tiles, and the right tile is primary`, async () => {
          const page = await open(state.query, language === 'ru' ? 'ru' : undefined)
          await page.setViewport({ width: 320, height: 760, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
          const seen = await look(page)
          expect(seen.text).toBe(state[language])
          expect(seen.overflows).toBe(false)
          expect(seen.pageScrolls).toBe(false)
          expect(seen.left).toBeGreaterThanOrEqual(0)
          expect(seen.right).toBeLessThanOrEqual(320)
          expect(seen.lines).toBeLessThanOrEqual(2) // it may wrap to two lines, never more
          expect(seen.above && seen.below).toBe(true)
          expect(seen.primary).toEqual(state.primary ? [state.primary] : [])
          await page.close()
        }, 60_000)
      }
    }

    for (const language of ['en', 'ru'] as const) {
      it(`${language === 'en' ? 'English' : 'Russian'}: the advice card and the word-of-the-day row, stacked, are told apart at 320px: the row is taller, has the lavender icon, and sits a little further away than the other blocks do`, async () => {
        const page = await open('due=50&real=1', language === 'ru' ? 'ru' : undefined)
        await page.setViewport({ width: 320, height: 760, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
        const seen = await page.evaluate(() => {
          const advice = document.querySelector('.home-advice') as HTMLElement
          const row = document.querySelector('.wotd') as HTMLElement
          const status = document.querySelector('.home-status') as HTMLElement
          const style = (el: Element) => getComputedStyle(el)
          const box = (el: Element) => el.getBoundingClientRect()
          return {
            hasBoth: !!advice && !!row,
            height: [box(advice).height, box(row).height],
            gaps: [box(advice).top - box(status).bottom, box(row).top - box(advice).bottom],
            iconBackground: style(row.querySelector('.wotd-icon')!).backgroundColor,
            surface: style(advice).backgroundColor,
            adviceHasIcon: !!advice.querySelector('svg'),
            order: !!(advice.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(status.compareDocumentPosition(advice) & Node.DOCUMENT_POSITION_FOLLOWING),
            tag: row.tagName,
            pageScrolls: document.documentElement.scrollWidth > window.innerWidth,
            overflows: [advice.scrollWidth > advice.clientWidth, row.scrollWidth > row.clientWidth],
          }
        })
        expect(seen.hasBoth).toBe(true)
        expect(seen.height[1]).toBeGreaterThanOrEqual(60)
        expect(seen.height[1]).toBeGreaterThan(seen.height[0] - 20) // not a squeezed line
        expect(seen.iconBackground).not.toBe(seen.surface) // the lavender circle, which the advice card has nothing like
        expect(seen.adviceHasIcon).toBe(false)
        expect(seen.gaps[1]).toBeGreaterThan(seen.gaps[0]) // a little further from the advice card than the advice card is from the status row
        expect(seen.gaps[1] - seen.gaps[0]).toBeLessThanOrEqual(6) // only a little: still the same page
        expect(seen.order).toBe(true)
        expect(seen.tag).toBe('BUTTON') // this page opens words
        expect(seen.pageScrolls).toBe(false)
        expect(seen.overflows).toEqual([false, false])
        await page.close()
      }, 60_000)
    }

    it('the primary tile looks different from the other: filled where the other is soft', async () => {
      const filledOf = async (query: string) => {
        const page = await open(query)
        const seen = await look(page)
        await page.close()
        return seen.learnReviewBackgrounds
      }
      const [learnWhenReview, reviewWhenReview] = await filledOf('due=50&pool=30')
      const [learnWhenLearn, reviewWhenLearn] = await filledOf('due=0&pool=30')
      const [learnQuiet, reviewQuiet] = await filledOf('due=0&pool=30&met=1')
      expect(reviewWhenReview).not.toBe(learnWhenReview) // review is the filled one
      expect(learnWhenLearn).not.toBe(reviewWhenLearn) // learn is the filled one
      expect(learnQuiet).toBe(reviewQuiet) // neither: both soft, the same
      expect(reviewWhenReview).toBe(learnWhenLearn) // the filled colour is the same whichever tile has it
      expect(learnWhenReview).not.toBe(reviewWhenReview) // Learn is the soft teal when Review is advised (and Review is the disabled grey when Learn is: nothing is due)
    }, 60_000)
  })
  describe('the word of the day row', () => {
    for (const language of ['en', 'ru'] as const) {
      const label = language === 'en' ? 'Word of the day' : 'Слово дня'
      const name = language === 'en' ? 'English' : 'Russian'

      it(`${name}: one button that opens the word, with its label, a chevron and a 44px-plus target, inside a 320×568 screen, the tiles still at the bottom`, async () => {
        const page = await open('due=50&real=1', language === 'ru' ? 'ru' : undefined)
        await page.setViewport({ width: 320, height: 568, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
        const seen = await page.evaluate(() => {
          const row = document.querySelector('.wotd') as HTMLElement
          const box = row.getBoundingClientRect()
          const inside = (el: Element) => el.getBoundingClientRect().left >= box.left && el.getBoundingClientRect().right <= box.right + 0.5
          const dock = document.querySelector('.home-dock')!.getBoundingClientRect()
          return {
            tag: row.tagName,
            label: row.querySelector('.wotd-label')?.textContent,
            aria: row.getAttribute('aria-label'),
            word: row.querySelector('.wotd-word')?.textContent,
            translation: row.querySelector('.wotd-translation')?.textContent,
            height: box.height,
            left: box.left,
            right: box.right,
            chevronInside: inside(row.querySelector('.wotd-chevron')!),
            textInside: inside(row.querySelector('.wotd-body')!),
            overflows: row.scrollWidth > row.clientWidth,
            pageScrolls: document.documentElement.scrollWidth > window.innerWidth,
            noOthers: ['.wotd-queue', '.wotd-sentence', '.pill', '.link-btn'].filter((selector) => row.querySelector(selector)),
            dockBottom: dock.bottom,
            innerHeight: window.innerHeight,
          }
        })
        expect(seen.tag).toBe('BUTTON')
        expect(seen.label).toBe(label)
        expect(seen.aria).toBe(`${label}: ${seen.word}, ${seen.translation}`)
        expect(seen.height).toBeGreaterThanOrEqual(60)
        expect(seen.left).toBeGreaterThanOrEqual(0)
        expect(seen.right).toBeLessThanOrEqual(320)
        expect(seen.chevronInside && seen.textInside).toBe(true)
        expect(seen.overflows).toBe(false)
        expect(seen.pageScrolls).toBe(false)
        expect(seen.noOthers).toEqual([])
        expect(seen.dockBottom).toBeLessThanOrEqual(seen.innerHeight) // the tiles and the dock under them stay where they were: at the bottom
        await page.close()
      }, 60_000)

      it(`${name}: pressing it opens the word (once), and it can be reached and shown focus by keyboard`, async () => {
        const page = await open('due=50&real=1', language === 'ru' ? 'ru' : undefined)
        const opened = () => page.evaluate(() => (window as never as { __opened: string[] }).__opened)
        expect(await opened()).toEqual([])
        for (let i = 0; i < 10 && !(await page.evaluate(() => document.activeElement?.classList.contains('wotd'))); i++) await page.keyboard.press('Tab')
        expect(await page.evaluate(() => document.activeElement?.classList.contains('wotd'))).toBe(true)
        expect(await page.evaluate(() => ({ style: getComputedStyle(document.activeElement!).outlineStyle, width: getComputedStyle(document.activeElement!).outlineWidth }))).toEqual({ style: 'solid', width: '2px' })
        await page.keyboard.press('Enter')
        expect(await opened()).toHaveLength(1)
        expect((await opened())[0]).toMatch(/\S/)
        await page.click('.wotd')
        expect(await opened()).toHaveLength(2)
        await page.close()
      }, 60_000)

      it(`${name}: with a notice above it at 320×568 nothing collides: the notice, the row and the tiles keep their gaps (the page then scrolls, as it did with the card)`, async () => {
        const page = await open('due=50&real=1&notice=1', language === 'ru' ? 'ru' : undefined)
        await page.setViewport({ width: 320, height: 568, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
        const seen = await page.evaluate(() => {
          const box = (selector: string) => {
            const { top, bottom } = document.querySelector(selector)!.getBoundingClientRect()
            return { top, bottom }
          }
          return { advice: box('.home-advice'), notice: box('.notice'), row: box('.wotd'), tiles: box('.home-tiles'), pageScrollsX: document.documentElement.scrollWidth > window.innerWidth }
        })
        expect(seen.notice.top).toBeGreaterThanOrEqual(seen.advice.bottom + 14)
        expect(seen.row.top).toBeGreaterThanOrEqual(seen.notice.bottom + 14)
        expect(seen.tiles.top).toBeGreaterThanOrEqual(seen.row.bottom + 14)
        expect(seen.pageScrollsX).toBe(false)
        await page.close()
      }, 60_000)
    }

    it('on a tall screen the row is right under the advice card, not centred in the space, and the tiles are at the bottom', async () => {
      const page = await open('due=50&real=1')
      await page.setViewport({ width: 360, height: 740, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
      const seen = await page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
        return { gap: box('.wotd').top - box('.home-advice').bottom, below: box('.home-tiles').top - box('.wotd').bottom }
      })
      expect(seen.gap).toBeLessThanOrEqual(24)
      expect(seen.below).toBeGreaterThan(150) // the free space is below the row
      await page.close()
    }, 60_000)
  })
  describe('the Home tiles: a label is never split', () => {
    const tilesOf = (page: Page) =>
      page.evaluate(() => {
        const intersects = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
        const grid = document.querySelector('.home-tiles') as HTMLElement
        return (Array.from(document.querySelectorAll('.tile')) as HTMLElement[]).map((tile) => {
          const label = tile.querySelector('.tile-label') as HTMLElement
          const sub = tile.querySelector('.tile-sub') as HTMLElement
          const count = tile.querySelector('.tile-count') as HTMLElement | null
          const box = tile.getBoundingClientRect()
          // the lines the label's own text is drawn on: one for a word that is whole
          const range = document.createRange()
          range.selectNodeContents(label)
          const lines = new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size
          const rect = (el: Element) => el.getBoundingClientRect()
          return {
            id: tile.dataset.tile,
            label: label.textContent,
            count: count?.textContent ?? null,
            lines,
            labelOverflows: label.scrollWidth > label.clientWidth,
            tileOverflows: tile.scrollWidth > tile.clientWidth,
            labelInside: rect(label).left >= box.left && rect(label).right <= box.right,
            subInside: rect(sub).left >= box.left && rect(sub).right <= box.right && rect(sub).bottom <= box.bottom + 0.5,
            countInside: count ? rect(count).left >= box.left && rect(count).right <= box.right && rect(count).bottom <= box.bottom + 0.5 && rect(count).top >= box.top : true,
            countOverlaps: count ? intersects(rect(count), rect(label)) || intersects(rect(count), rect(sub)) : false,
            iconOverlaps: intersects(rect(tile.querySelector('.tile-icon')!), rect(label)),
            inGrid: box.left >= grid.getBoundingClientRect().left - 0.5 && box.right <= grid.getBoundingClientRect().right + 0.5,
            pageScrolls: document.documentElement.scrollWidth > window.innerWidth,
          }
        })
      })

    for (const language of ['en', 'ru'] as const) {
      for (const [digits, learn, review, query] of [[1, '5', '5', 'due=5&pool=5&limit=300'], [2, '50', '20', 'due=50&pool=50&limit=300'], [3, '300', '20', 'due=500&pool=500&limit=300']] as const) {
        for (const width of [320, 360, 390]) {
          it(`${language === 'en' ? 'English' : 'Russian'}, ${digits}-digit counts, ${width}px: all three labels whole, nothing overflows or overlaps`, async () => {
            const page = await open(query, language === 'ru' ? 'ru' : undefined)
            await page.setViewport({ width, height: 760, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
            const tiles = await tilesOf(page)
            expect(tiles.map((t) => t.label)).toEqual(language === 'en' ? ['Learn', 'Review', 'Practice'] : ['Учить', 'Повторить', 'Практика'])
            expect(tiles.map((t) => t.count)).toEqual([learn, review, null]) // Learn offers the smaller of the pool and the goal (300), Review one session's portion (20, with "of 500" under its label)
            for (const t of tiles) {
              expect(t.lines, `${t.id}: "${t.label}" is split over lines`).toBe(1)
              expect(t.labelOverflows, `${t.id} label overflows`).toBe(false)
              expect(t.tileOverflows, `${t.id} tile overflows`).toBe(false)
              expect(t.labelInside, `${t.id} label is outside its tile`).toBe(true)
              expect(t.subInside, `${t.id} sub is outside its tile`).toBe(true)
              expect(t.countInside, `${t.id} count is outside its tile`).toBe(true)
              expect(t.countOverlaps, `${t.id} count overlaps the text`).toBe(false)
              expect(t.iconOverlaps, `${t.id} icon overlaps the label`).toBe(false)
              expect(t.inGrid, `${t.id} is outside the grid`).toBe(true)
              expect(t.pageScrolls).toBe(false)
            }
            await page.close()
          }, 60_000)
        }
      }
    }

    it('also with the Practice tile enabled and a count of 999 in Review: the same, at 320px', async () => {
      const page = await open('due=999&pool=999&limit=999')
      await page.setViewport({ width: 320, height: 760, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
      for (const t of await tilesOf(page)) {
        expect(t.lines, t.id).toBe(1)
        expect(t.countInside && t.subInside && !t.countOverlaps && !t.labelOverflows, t.id).toBe(true)
      }
      await page.close()
    }, 60_000)

    // The tiles are a row of three now, too narrow for the count to sit beside the label (it used to, and dropped to its own line only when it did not fit):
    // the count is always in the top row with the icon, on the right, above the label.
    it('the count is in the top row, on the right of the icon and above the label, however many digits it has', async () => {
      for (const query of ['due=5&pool=5&limit=300', 'due=500&pool=500&limit=300']) {
        const page = await open(query)
        await page.setViewport({ width: 320, height: 760, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
        const place = await page.evaluate(() => {
          const tile = document.querySelector('[data-tile="review"]')!
          const rect = (s: string) => tile.querySelector(s)!.getBoundingClientRect()
          return { aboveLabel: rect('.tile-count').bottom <= rect('.tile-label').top + 0.5, rightOfIcon: rect('.tile-count').left >= rect('.tile-icon').right, sameTop: Math.abs(rect('.tile-count').top - rect('.tile-icon').top) < 6 }
        })
        expect(place, query).toEqual({ aboveLabel: true, rightOfIcon: true, sameTop: true })
        await page.close()
      }
    }, 60_000)
  })
})

import { existsSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Browser, Page } from 'puppeteer-core'
import { createServer, type ViteDevServer } from 'vite'
import { closeBrowser, closeServer, launchBrowser } from '../testing/browser'
import { PHRASE_FIXTURES } from '../testing/phrasesFixture'

/**
 * Phrases (words the person added with a space in them) on the screens that show a headword, in a real browser at 320 and 360px: the Learn card and both faces of the Review card
 * (src/testing/genderHarness.tsx with ?phrases=1), Matching's tiles (src/testing/logHarness.tsx with ?screen=matching&phrases=1), and the Words row and a word's detail
 * (src/testing/wordsHarness.tsx, a phrase added through the form). A headword wraps between its words, never leaves its card, and nothing makes the page scroll sideways.
 * Needs a Chrome or Chromium; skipped without one (CHROME_PATH).
 */
const CHROME = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && existsSync(p))

const LONGEST = PHRASE_FIXTURES.find((p) => p.es.length === 50)!

describe.skipIf(!CHROME)('phrases on the cards, in Matching and in the Words list', () => {
  let server: ViteDevServer
  let browser: Browser
  let base: string

  beforeAll(async () => {
    server = await createServer({ configFile: 'vite.config.ts', logLevel: 'error', server: { host: '127.0.0.1', port: 5287, strictPort: false } })
    await server.listen()
    base = server.resolvedUrls!.local[0].replace(/\/$/, '')
    browser = await launchBrowser(CHROME)
  }, 60_000)

  afterAll(async () => {
    await closeBrowser(browser)
    await closeServer(server)
  })

  async function open(path: string, width: number, height = 900): Promise<Page> {
    const tab = await (await browser.createBrowserContext()).newPage()
    await tab.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }])
    await tab.setViewport({ width, height, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    await tab.goto(`${base}/src/testing/${path}`, { waitUntil: 'networkidle0' })
    return tab
  }

  describe('the Learn card and the Review card', () => {
    for (const [name, query, kinds] of [
      ['English', 'phrases=1', { phrase: 'Phrase', expression: 'Expression', idiom: 'Idiom' }],
      ['Russian with the transcription', 'phrases=1&lang=ru&tr=1', { phrase: 'Фраза', expression: 'Выражение', idiom: 'Идиома' }],
    ] as const) {
      for (const width of [320, 360]) {
        it(`${name} at ${width}px: every headword stays inside its card on Learn and on both faces of Review, with its kind and the highlighted span, and nothing scrolls sideways`, async () => {
          const page = await open(`genderHarness.html?${query}`, width)
          await page.waitForSelector('body[data-ready="1"]')
          await page.evaluate(() => document.fonts.ready)
          const rows = await page.evaluate(() =>
            Array.from(document.querySelectorAll('section[data-key]')).map((section) => {
              const face = (selector: string) => {
                const h = section.querySelector(`${selector} .wc-headword`) as HTMLElement
                const box = (section.querySelector(selector) as HTMLElement).getBoundingClientRect()
                const rects = Array.from(h.querySelectorAll('*')).concat(h).flatMap((el) => Array.from(el.getClientRects()))
                return { overflow: h.scrollWidth > h.clientWidth + 1, right: Math.max(...rects.map((r) => r.right)), cardRight: box.right, left: Math.min(...rects.map((r) => r.left)) }
              }
              const learn = section.querySelector('.case-learn') as HTMLElement
              return {
                key: (section as HTMLElement).dataset.key!,
                learn: face('.case-learn'),
                front: face('.flip-front'),
                back: face('.flip-back'),
                kind: learn.querySelector('.wc-pos')?.textContent ?? null,
                mark: learn.querySelector('mark')?.textContent ?? null,
                tr: (learn.querySelector('.wc-headword .wc-tr') as HTMLElement | null)?.textContent ?? null,
                article: learn.querySelector('.wc-article, .wc-headword .article') !== null,
              }
            }),
          )
          expect(rows).toHaveLength(PHRASE_FIXTURES.length)
          for (const [i, r] of rows.entries()) {
            const fixture = PHRASE_FIXTURES[i]
            for (const face of ['learn', 'front', 'back'] as const) {
              expect(r[face].overflow, `${r.key} ${face}`).toBe(false)
              expect(r[face].right, `${r.key} ${face} stays inside the card`).toBeLessThanOrEqual(r[face].cardRight + 1)
              expect(r[face].left, `${r.key} ${face}`).toBeGreaterThanOrEqual(0)
            }
            expect(r.kind, r.key).toBe(kinds[fixture.pos])
            expect(r.mark, `${r.key}: the stored span is what is highlighted`).toBe(fixture.form)
            expect(r.article, `${r.key}: a phrase has no article`).toBe(false)
            expect(r.tr, `${r.key}: a phrase the person added has no transcription, even with it on`).toBeNull()
          }
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
          await page.close()
        }, 60_000)
      }
    }
  })

  describe('the highlighted span', () => {
    it('takes no room in the line, so an opening «¿» stays against its phrase, and it is painted behind the text, so the mark before it stays whole', async () => {
      const page = await open('genderHarness.html?phrases=1', 360)
      await page.waitForSelector('.case-learn .wc-sentence mark')
      await page.evaluate(() => document.fonts.ready)
      const seen = await page.$$eval('.case-learn .wc-sentence mark', (marks) =>
        marks.flatMap((mark) => {
          const before = mark.previousSibling as Text | null
          if (!before || !/[¿¡]$/.test(before.data)) return []
          const at = (node: Text, i: number) => {
            const range = document.createRange()
            range.setStart(node, i)
            range.setEnd(node, i + 1)
            return range.getBoundingClientRect()
          }
          const sign = at(before, before.length - 1)
          const first = at(mark.firstChild as Text, 0)
          return [{ gap: first.left - sign.right, sameLine: Math.abs(first.top - sign.top) < 3, behind: getComputedStyle(mark).zIndex === '-1' && getComputedStyle(mark.parentElement!).isolation === 'isolate' }]
        }),
      )
      expect(seen.length).toBeGreaterThan(0)
      for (const s of seen) {
        expect(Math.abs(s.gap)).toBeLessThan(0.5)
        expect(s).toMatchObject({ sameLine: true, behind: true })
      }
      await page.close()
    }, 60_000)
  })

  describe('Matching', () => {
    for (const width of [320, 360]) {
      for (const [name, at] of [
        ['a long idiom among shorter phrases', 0],
        ['the longest phrase (50 characters, long words) and a six-word one', 7],
      ] as const) {
        it(`at ${width}px, ${name}: a long headword has a smaller type, every tile holds its text, and nothing scrolls sideways`, async () => {
          const page = await open(`logHarness.html?screen=matching&phrases=1&phrasesAt=${at}&learned=5`, width, 800)
          await page.waitForSelector('.match-tile')
          await page.evaluate(() => document.fonts.ready)
          const tiles = await page.$$eval('.match-tile', (els) =>
            els.map((e) => {
              const box = e.getBoundingClientRect()
              const col = (e.parentElement as HTMLElement).getBoundingClientRect()
              return { text: e.textContent ?? '', es: e.classList.contains('is-es'), long: e.classList.contains('is-long'), size: parseFloat(getComputedStyle(e).fontSize), overflow: e.scrollWidth > e.clientWidth + 1, right: box.right, colRight: col.right, height: box.height }
            }),
          )
          const spanish = tiles.filter((t) => t.es)
          expect(spanish).toHaveLength(5)
          const longest = Math.max(...spanish.map((t) => [...t.text].length))
          expect(longest).toBeGreaterThan(16) // the group does have a long headword
          for (const t of spanish) {
            expect(t.long, t.text).toBe([...t.text].length > 16)
            expect(t.overflow, t.text).toBe(false)
            expect(t.right, t.text).toBeLessThanOrEqual(t.colRight + 1)
            expect(t.height, `${t.text}: at most five lines of the smaller type (the worst case, long words that cannot break between words)`).toBeLessThanOrEqual(130)
          }
          expect(Math.min(...spanish.filter((t) => t.long).map((t) => t.size))).toBeLessThan(18)
          const short = spanish.filter((t) => !t.long)
          if (short.length > 0) expect(short[0].size).toBe(18) // a short one is as it was
          for (const t of tiles.filter((x) => !x.es)) expect(t.overflow, t.text).toBe(false)
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
          await page.close()
        }, 60_000)
      }
    }
  })

  describe('the Words list and a word\'s detail', () => {
    for (const width of [320, 360]) {
      it(`at ${width}px: the longest phrase takes one row like any word, its kind beside it, and its detail card stays inside the screen`, async () => {
        const page = await open('wordsHarness.html', width, 760)
        await page.waitForFunction(() => (window as never as { __ready?: boolean }).__ready === true)
        await page.waitForSelector('.word-row')
        await page.evaluate((p) => {
          ;(window as never as { __enrichImpl: unknown }).__enrichImpl = async () => ({
            ok: true,
            value: { enTranslation: p.en, ruTranslation: p.ru, exampleSentence: p.example, exampleTranslationEn: 'x', exampleTranslationRu: 'у', esRioplatense: null, isRioplatenseVariant: false, region: null, register: null, esStandard: null, wordFormInExample: p.form, phraseType: 'idiom' },
          })
        }, LONGEST)
        await page.click('button[aria-label="Add a word"]')
        await page.waitForSelector('.word-form')
        await page.type('.word-form input.form-input', LONGEST.es)
        await page.click('.form-actions .btn-primary')
        await page.waitForSelector('.form-word')
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width) // the details step too
        await page.click('.form-actions .btn-primary')
        await page.waitForSelector('.words-search')
        await page.type('.words-search input, input.words-search', 'desafortunadamente estac')
        await page.waitForSelector('.word-row')
        const row = await page.$eval('.word-row', (r) => {
          const main = r.querySelector('.word-row-main') as HTMLElement
          const head = r.querySelector('.word-row-head') as HTMLElement
          const pos = r.querySelector('.word-row-pos') as HTMLElement
          const box = r.getBoundingClientRect()
          return { text: head.textContent, pos: pos.textContent, posRight: pos.getBoundingClientRect().right, rowRight: box.right, rowHeight: box.height, mainOverflow: main.scrollWidth > main.clientWidth + 1 }
        })
        expect(row.text).toBe(LONGEST.es)
        expect(row.pos).toBe('idiom')
        expect(row.posRight).toBeLessThanOrEqual(row.rowRight)
        expect(row.mainOverflow).toBe(false)
        await page.click('.word-row-main')
        await page.waitForSelector('.word-detail')
        const detail = await page.$eval('.word-detail', (d) => {
          const h = d.querySelector('.wc-headword') as HTMLElement
          const rects = Array.from(h.getClientRects())
          return { overflow: h.scrollWidth > h.clientWidth + 1, right: Math.max(...rects.map((r) => r.right)), mark: d.querySelector('mark')?.textContent ?? null }
        })
        expect(detail.overflow).toBe(false)
        expect(detail.right).toBeLessThanOrEqual(width)
        expect(detail.mark).toBe(LONGEST.form)
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        await page.close()
      }, 90_000)
    }
  })
})

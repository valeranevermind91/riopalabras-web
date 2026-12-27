import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseSettings } from '../data/settings'
import { NEWS_SEEN_KEY, WHATS_NEW, hasUnreadNews, newsFor, seenNewsPatch, type NewsEntry } from '../data/whatsNew'
import { createWriteQueue } from '../data/writeQueue'
import { WhatsNewScreen } from '../screens/WhatsNew'
import { SettingsScreen } from '../screens/Settings'
import { flagStore } from './featureFlags'
import { setLanguage } from './language'
import { useNews } from './useNews'

// The "Topics" entry (id topic-sets) is written ahead of the day topic_sets goes to everyone, and is shown only to a person who has that flag on: not listed, no dot on the
// gear, not marked as seen for someone who cannot see the feature yet. A person is "on" when the flag request has answered and names it; unknown, loading and failed are off.

const queue = createWriteQueue({ sendProgress: async () => {}, sendSettings: async () => {} })
const NOW = new Date()
const entry = (id: string, at: string, flag?: 'topic_sets'): NewsEntry => ({ id, at, ...(flag ? { flag } : {}), en: { title: `${id} title`, text: `${id} text` }, ru: { title: `${id} заголовок`, text: `${id} текст` } })

const turnOn = (...flags: string[]) => flagStore.load(`user-${Math.random()}`, async () => new Set(flags))

beforeEach(() => flagStore.clear())
afterEach(() => {
  flagStore.clear()
  setLanguage('en')
})

describe('newsFor', () => {
  const entries = [entry('plain', '2026-01-02T10:00'), entry('flagged', '2026-01-03T10:00', 'topic_sets')]

  it('keeps the entries with no flag, and those whose flag is on', () => {
    expect(newsFor(entries, () => true, 'en').map((e) => e.id)).toEqual(['plain', 'flagged'])
    expect(newsFor(entries, () => false, 'en').map((e) => e.id)).toEqual(['plain'])
    expect(newsFor(entries, (flag) => flag === 'topic_sets', 'en').map((e) => e.id)).toEqual(['plain', 'flagged'])
  })
})

describe('the Topics entry', () => {
  const topics = WHATS_NEW.find((e) => e.id === 'topic-sets')!

  it('is there, is the newest of the entries for both languages, and names the topic_sets flag', () => {
    expect(topics).toBeDefined()
    expect(topics.flag).toBe('topic_sets')
    expect(WHATS_NEW.filter((e) => !e.language)[0].id).toBe('topic-sets')
  })

  it('says what the owner wrote, in both languages (a non-breaking space before the Russian dash)', () => {
    expect(topics.ru.title).toBe('Темы')
    expect(topics.ru.text).toBe('Выберите, какие темы вам важны и сколько нужно фраз\u00a0— слова и фразы из этих тем будут попадаться чаще. Настроить можно на главном экране или в Настройках → Темы.')
    expect(topics.en.title).toBe('Topics')
    expect(topics.en.text).toBe('Choose which topics matter to you and how many phrases you want: words and phrases from those topics will come up more often. You can set it up on the home screen or in Settings → Topics.')
  })

  it('is the only entry with a flag', () => {
    expect(WHATS_NEW.filter((e) => e.flag).map((e) => e.id)).toEqual(['topic-sets'])
  })
})

describe('useNews', () => {
  const Probe = ({ entries }: { entries: readonly NewsEntry[] }) => createElement('p', null, useNews(entries).map((e) => e.id).join(','))
  const html = (entries: readonly NewsEntry[]) => renderToStaticMarkup(createElement(Probe, { entries }))
  const entries = [entry('flagged', '2026-01-03T10:00', 'topic_sets'), entry('plain', '2026-01-02T10:00')]

  it('hides a flagged entry until the flag answer is in and names the flag: not loaded, failed, and another flag are all off', async () => {
    expect(html(entries)).toBe('<p>plain</p>') // nothing asked yet
    await flagStore.load('u1', async () => {
      throw new Error('offline')
    })
    expect(flagStore.getSnapshot().status).toBe('failed')
    expect(html(entries)).toBe('<p>plain</p>')
    flagStore.clear()
    await turnOn('some_other_flag')
    expect(html(entries)).toBe('<p>plain</p>')
  })

  it('shows it for a person who has topic_sets on', async () => {
    await turnOn('topic_sets')
    expect(html(entries)).toBe('<p>flagged,plain</p>')
  })

  it('the three screens that list or count the entries all take them from it', () => {
    for (const file of ['src/screens/Home.tsx', 'src/screens/Settings.tsx', 'src/screens/WhatsNew.tsx']) expect(readFileSync(file, 'utf8'), file).toMatch(/const news = useNews\(allNews\)/)
  })
})

describe('on the real screens, with the real entries', () => {
  const data = (raw: Record<string, unknown> = {}) => ({ settings: parseSettings(raw), getSettings: () => parseSettings(raw), applySettings: () => {} }) as never
  const whatsNew = () => renderToStaticMarkup(createElement(WhatsNewScreen, { data: data(), queue, now: NOW }))

  it('What\'s new: the Topics entry is not listed with the flag off, and is, first, with it on', async () => {
    expect(whatsNew()).not.toContain('id="news-topic-sets"')
    await turnOn('topic_sets')
    const on = whatsNew()
    expect(on).toContain('id="news-topic-sets"')
    expect(on.indexOf('id="news-topic-sets"')).toBeLessThan(on.indexOf('id="news-two-buttons-after-again"'))
    expect(on).toContain('Choose which topics matter to you')
  })

  it('in Russian: «Темы» with the Russian text, with the flag on', async () => {
    setLanguage('ru')
    await turnOn('topic_sets')
    const html = whatsNew()
    expect(html).toContain('Выберите, какие темы вам важны')
    expect(html).toContain('Настроить можно на главном экране или в Настройках → Темы.')
  })

  it('the dot: for someone who has read everything else, the Topics entry makes none while the flag is off, and makes one when it is on (Home\'s gear uses the same list)', async () => {
    const newest = WHATS_NEW.find((e) => !e.flag && !e.language)!.at // everything an English reader has, but the Topics entry, is read
    const upToDate = { whats_new_seen: newest }
    const settingsFor = (raw: Record<string, unknown>) =>
      renderToStaticMarkup(createElement(SettingsScreen, { data: data(raw), queue, theme: { choice: 'system', set: () => {} }, onOpenDebug: () => {}, onOpenWhatsNew: () => {}, onOpenAbout: () => {}, onOpenHow: () => {}, now: NOW, botUsername: 'riopalabras_bot' }))
    const unread = 'aria-label="What&#x27;s new, unread"'
    expect(settingsFor(upToDate)).not.toContain(unread)
    expect(settingsFor(upToDate)).toContain('What&#x27;s new') // the row is there, read
    await turnOn('topic_sets')
    expect(settingsFor(upToDate)).toContain(unread)
    // what the screen would otherwise do: the same answer from the data function with the entry in and out
    expect(hasUnreadNews({ whatsNewSeen: newest }, NOW, newsFor(WHATS_NEW, () => false, 'en'))).toBe(false)
    expect(hasUnreadNews({ whatsNewSeen: newest }, NOW, newsFor(WHATS_NEW, () => true, 'en'))).toBe(true)
  })

  it('opening What\'s new without the flag marks only what could be seen: the Topics entry stays unread until the flag is on', () => {
    const newest = WHATS_NEW.find((e) => !e.flag && !e.language)!.at
    const without = seenNewsPatch({ whatsNewSeen: null }, NOW, newsFor(WHATS_NEW, () => false, 'en'))
    expect(without).toEqual({ [NEWS_SEEN_KEY]: newest })
    expect(without?.[NEWS_SEEN_KEY]).not.toBe(WHATS_NEW.find((e) => e.id === 'topic-sets')!.at)
    expect(seenNewsPatch({ whatsNewSeen: newest }, NOW, newsFor(WHATS_NEW, () => true, 'en'))).toEqual({ [NEWS_SEEN_KEY]: WHATS_NEW.find((e) => e.id === 'topic-sets')!.at })
  })
})

describe('the entry about dictionary words without a limit is for the Russian interface only', () => {
  const data = (raw: Record<string, unknown> = {}) => ({ settings: parseSettings(raw), getSettings: () => parseSettings(raw), applySettings: () => {} }) as never
  const whatsNew = () => renderToStaticMarkup(createElement(WhatsNewScreen, { data: data(), queue, now: NOW }))
  const free = WHATS_NEW.find((e) => e.id === 'dictionary-words-free')!

  it('newsFor keeps an entry that names a language only for that language', () => {
    const one: NewsEntry = { ...entry('ru-only', '2026-01-04T10:00'), language: 'ru' }
    expect(newsFor([one], () => true, 'ru')).toEqual([one])
    expect(newsFor([one], () => true, 'en')).toEqual([])
  })

  it('says what the owner wrote (a non-breaking space before the dash), and is the only entry with a language', () => {
    expect(free.ru.title).toBe('Слова из словаря\u00a0— без лимита')
    expect(free.ru.text).toBe('Слова из словаря теперь можно добавлять через бота без ограничений: просто напишите слово по-испански. Лимит 3 в день остался только для перевода с русского и голосовых.')
    expect(WHATS_NEW.filter((e) => e.language).map((e) => [e.id, e.language])).toEqual([['dictionary-words-free', 'ru']])
    expect(WHATS_NEW[0]).toBe(free)
  })

  it('is listed with the app in Russian and not in English', () => {
    expect(whatsNew()).not.toContain('id="news-dictionary-words-free"')
    setLanguage('ru')
    expect(whatsNew()).toContain('id="news-dictionary-words-free"')
  })

  it('makes no dot for an English reader who has read the rest, and does once the app is in Russian', () => {
    const read = WHATS_NEW.find((e) => !e.flag && !e.language)!.at
    expect(hasUnreadNews({ whatsNewSeen: read }, NOW, newsFor(WHATS_NEW, () => false, 'en'))).toBe(false)
    expect(hasUnreadNews({ whatsNewSeen: read }, NOW, newsFor(WHATS_NEW, () => false, 'ru'))).toBe(true)
  })
})

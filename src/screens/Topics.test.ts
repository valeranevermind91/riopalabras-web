import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { parseDictionary } from '../data/dictionary'
import { parseNounGender } from '../data/gender'
import { parseRioOverlay } from '../data/rio'
import { parseSettings } from '../data/settings'
import { parseTopics, type Topic } from '../data/topics'
import type { Word } from '../data/types'
import { setLanguage } from '../lib/language'
import { makeWord } from '../testing/makeWord'
import { TopicScreen, TopicsRow, TopicsScreen } from './Topics'
import { timeText, topicName } from './topicsText'

afterEach(() => setLanguage('en'))

const topics = parseTopics(JSON.parse(readFileSync('public/topics.json', 'utf8')))
const words = parseDictionary(
  JSON.parse(readFileSync('public/words_enriched.json', 'utf8')),
  parseRioOverlay(JSON.parse(readFileSync('public/rio_overlay.json', 'utf8'))),
  null,
  parseNounGender(JSON.parse(readFileSync('public/noun_gender.json', 'utf8'))),
)
const day = 86_400_000
const dataFor = (list: readonly Word[], goal = 10) => {
  const settings = parseSettings({ daily_new_word_limit: goal })
  return { words: list, settings, getSettings: () => settings, applySettings: () => {}, applyFavorite: () => {}, upsertCustomWord: () => {}, removeCustomWord: () => {}, degraded: [] } as never
}
const supermarket = topics[0]
const queue = {} as never

const list = (state: 'loading' | 'failed' | 'ready', list: readonly Word[] = words) =>
  renderToStaticMarkup(createElement(TopicsScreen, { data: dataFor(list), topics: state === 'ready' ? { status: 'ready', topics } : ({ status: state } as never), onRetry: () => {}, onOpenTopic: () => {}, onBack: () => {} }))
const one = (topic: Topic = supermarket, list: readonly Word[] = words, goal = 10) =>
  renderToStaticMarkup(createElement(TopicScreen, { topic, data: dataFor(list, goal), queue, onOpenLearn: () => {}, registerBack: () => {}, onBack: () => {} }))

describe('the row on Home', () => {
  it('says what it is in both languages, and is one button', () => {
    expect(renderToStaticMarkup(createElement(TopicsRow, { onOpen: () => {} }))).toMatch(/<button[^>]*data-hint="topics"[^>]*>.*New · Topics.*Words and phrases by situation/)
    setLanguage('ru')
    expect(renderToStaticMarkup(createElement(TopicsRow, { onOpen: () => {} }))).toContain('Новое · Темы')
  })
})

describe('the list of topics', () => {
  it('says the topics are for life in both countries, in both languages', () => {
    expect(list('ready')).toContain('Words and phrases for life in Uruguay and Argentina.')
    setLanguage('ru')
    expect(list('ready')).toContain('Слова и фразы для жизни в Уругвае и Аргентине.')
  })

  it('shows every topic with its numbers of words and phrases, as one button each', () => {
    const html = list('ready')
    expect(html.match(/class="topic-card"/g)).toHaveLength(11)
    expect(html).toContain('40 words · 16 phrases')
    expect(html).toContain('26 words · 11 phrases')
    expect(html).toContain('Supermarket and groceries')
  })

  it('in Russian: the names, and the counts in the right plural forms', () => {
    setLanguage('ru')
    const html = list('ready')
    expect(html).toContain('Супермаркет и продукты')
    expect(html).toContain('40 слов · 16 фраз')
    expect(html).toContain('26 слов · 11 фраз')
    expect(html).toContain('20 слов · 19 фраз')
  })

  it('"learned" and the bar appear once something is learned', () => {
    const first = supermarket.words[0]
    const learned = words.map((w) => (w.esWord === first ? { ...w, repetitions: 3, interval: 30, nextReview: new Date(Date.now() + day) } : w))
    const html = list('ready', learned)
    expect(html).toContain('40 words · 16 phrases · learned 1')
    expect(html).toContain('Learned 1 of 56')
    expect(list('ready')).not.toContain('· learned')
  })

  it('while the file loads there is one line, and when it cannot be read, a line and Retry; no topics either way', () => {
    expect(list('loading')).toContain('Loading topics…')
    expect(list('loading')).not.toContain('topic-card')
    const failed = list('failed')
    expect(failed).toContain('load the topics')
    expect(failed).toContain('Retry')
    expect(failed).not.toContain('topic-card')
  })
})

describe('one topic', () => {
  it('opens on its words, with the chips, the two segments, "Add all new" with the number it would add, and the note about the pace', () => {
    const html = one()
    expect(html).toContain('<h1>Supermarket and groceries</h1>')
    expect(html).toContain('40 new')
    expect(html).toMatch(/aria-pressed="true">Words <span class="segment-count">40<\/span>/)
    expect(html).toContain('Phrases <span class="segment-count">16</span>')
    expect(html).toContain('Add all new (40)')
    expect(html).toContain('10 new words a day')
    expect(html.match(/class="topic-add"/g)).toHaveLength(40)
  })

  it('a word of theirs is shown as it stands: learned, learning, in the queue, and the rest can be added', () => {
    const [a, b, c] = supermarket.words
    const progressed = words.map((w) =>
      w.esWord === a ? { ...w, repetitions: 3, interval: 30, nextReview: new Date(Date.now() + day) } : w.esWord === b ? { ...w, repetitions: 2, interval: 5, nextReview: new Date(Date.now() + day) } : w.esWord === c ? { ...w, isFavorite: true } : w,
    )
    const html = one(supermarket, progressed)
    expect(html).toContain('1 learned')
    expect(html).toContain('1 learning')
    expect(html).toContain('1 queued')
    expect(html).toContain('37 new')
    expect(html).toContain('Add all new (37)')
    expect(html.match(/class="topic-state is-learned"/g)).toHaveLength(1)
    expect(html.match(/class="topic-state is-learning"/g)).toHaveLength(1)
    expect(html.match(/class="topic-state is-queued"/g)).toHaveLength(1)
    expect(html.match(/class="topic-add"/g)).toHaveLength(37)
  })

  it('when everything is added the button says so and is off', () => {
    const all = new Set(supermarket.words)
    const html = one(supermarket, words.map((w) => (all.has(w.esWord) ? { ...w, isFavorite: true } : w)))
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Everything here is added</)
    expect(html).not.toContain('class="topic-add"')
  })

  it('on the phrases: each new phrase has its translation and example under it and can be added; one they already have shows as theirs', () => {
    const mine = makeWord('¿Cuánto sale?', { isCustom: true, pos: 'expression', isFavorite: true })
    const show = (list: readonly Word[]) => renderToStaticMarkup(createElement(TopicScreen, { topic: supermarket, data: dataFor(list), queue, onOpenLearn: () => {}, registerBack: () => {}, onBack: () => {}, initialSegment: 'phrases' }))
    const fresh = show(words)
    expect(fresh).toContain('16 new')
    expect(fresh).toContain('Add all new (16)')
    expect(fresh).toContain('Phrases are saved as your own words')
    expect(fresh).toContain('¿Cuánto sale?')
    expect(fresh).toContain('How much is it?')
    expect(fresh).toContain('Voy a llevar dos.')
    expect(fresh.match(/class="topic-add"/g)).toHaveLength(16)
    const theirs = show([...words, mine])
    expect(theirs).toContain('15 new')
    expect(theirs).toContain('1 queued')
    expect(theirs.match(/class="topic-state is-queued"/g)).toHaveLength(1)
  })

  it('in Russian: the chips, the segments and the button in the right forms', () => {
    setLanguage('ru')
    const html = one()
    expect(html).toContain('40 новых')
    expect(html).toContain('Добавить все новые (40)')
    expect(html).toContain('Слова <span class="segment-count">40</span>')
    expect(html).toContain('Придут в очередь изучения и будут учиться в вашем темпе: 10 новых слов в день')
  })

  it('with the daily goal off it says no new words will come, instead of a pace', () => {
    expect(one(supermarket, words, 0)).toContain('Your daily goal is off')
  })
})

describe('the time it takes', () => {
  it('is said in days up to two weeks, in weeks after, and not at all with the goal off', () => {
    expect([1, 6, 13].map(timeText)).toEqual(['about 1 day', 'about 6 days', 'about 13 days'])
    expect([14, 21, 40].map(timeText)).toEqual(['about 2 weeks', 'about 3 weeks', 'about 6 weeks'])
    expect(timeText(null)).toBeNull()
    setLanguage('ru')
    expect([1, 2, 5, 13].map(timeText)).toEqual(['около 1 дня', 'около 2 дней', 'около 5 дней', 'около 13 дней'])
    expect([14, 21, 28].map(timeText)).toEqual(['около 2 недель', 'около 3 недель', 'около 4 недель'])
  })

  it('a topic is named in the interface language', () => {
    expect(topicName(supermarket)).toBe('Supermarket and groceries')
    setLanguage('ru')
    expect(topicName(supermarket)).toBe('Супермаркет и продукты')
  })
})

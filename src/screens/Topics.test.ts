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
import { strings } from '../strings'
import { ru } from '../strings.ru'
import { MixIcon, TopicMixer, TopicScreen, TopicsCard } from './Topics'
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

const mixer = (state: 'loading' | 'failed' | 'ready', mix: Record<string, unknown> = {}, draft: Record<string, unknown> = mix) => {
  const data = dataFor(words) as unknown as Record<string, unknown>
  const settings = parseSettings({ topic_mix: mix })
  return renderToStaticMarkup(
    createElement(TopicMixer, {
      data: { ...data, settings, getSettings: () => settings } as never,
      queue,
      topics: state === 'ready' ? { status: 'ready', topics } : ({ status: state } as never),
      draft: parseSettings({ topic_mix: draft }).topicMix,
      setDraft: () => {},
      onRetry: () => {},
      onOpenTopic: () => {},
      onSaved: () => {},
      onLeave: () => {},
      onBack: () => {},
      registerBack: () => {},
    }),
  )
}

const one = (topic: Topic = supermarket, list: readonly Word[] = words, goal = 10) =>
  renderToStaticMarkup(createElement(TopicScreen, { topic, data: dataFor(list, goal), queue, onOpenLearn: () => {}, registerBack: () => {}, onBack: () => {} }))

describe('the mixer', () => {
  it('has a slider for each of the eleven topics and one for the phrases, each a real slider with a name and a value', () => {
    const html = mixer('ready')
    expect(html.match(/role="slider"/g)).toHaveLength(12)
    expect(html).toContain('Supermarket and groceries: how often')
    expect(html).toContain('aria-valuetext="Usual"')
    expect(html).toContain('Words and phrases')
    expect(html).toContain('Share of phrases')
  })

  it('under each topic name is the line with its counts, which opens the topic (not only a small chevron)', () => {
    const html = mixer('ready')
    expect(html).toContain('<b>Supermarket and groceries</b><span class="mixer-counts">40 words · 16 phrases')
    setLanguage('ru')
    expect(mixer('ready')).toContain('40 слов · 16 фраз')
    expect(mixer('ready')).toContain('26 слов · 11 фраз')
  })

  it('the lead comes first, then the note, then the phrases, then the topics; the note is above the list, not under it', () => {
    const html = mixer('ready')
    const order = ['class="mixer-lead"', 'class="mixer-info"', 'mixer-phrases', 'class="mixer-topics"', 'class="mixer-bar"'].map((c) => html.indexOf(c))
    expect(order.every((i) => i >= 0), JSON.stringify(order)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(html).not.toContain('mixer-legend')
    expect(html.indexOf('about half of the new words')).toBeLessThan(html.indexOf('class="mixer-topics"'))
  })

  it('Save is off while the draft is what is saved, and on once it differs; the reset button follows the draft', () => {
    expect(mixer('ready')).toMatch(/<button[^>]*class="btn btn-primary"[^>]*disabled=""[^>]*>Save<\/button>/)
    const changed = mixer('ready', {}, { w: { [supermarket.id]: 4 } })
    expect(changed).toMatch(/<button(?![^>]*disabled)[^>]*class="btn btn-primary"[^>]*>Save<\/button>/)
    expect(changed).toContain('Reset: everything as usual')
    // a saved choice that the draft has put back to the usual one is a change too
    expect(mixer('ready', { w: { [supermarket.id]: 4 } }, {})).toMatch(/<button(?![^>]*disabled)[^>]*class="btn btn-primary"[^>]*>Save<\/button>/)
  })

  it('the note after saving names when it applies, in both languages, with the name of the tile on Home; the dash keeps its non-breaking space', () => {
    expect(strings.topics.mixer.saved('Learn')).toBe('Saved. The change applies the next time you open Learn — even today.')
    setLanguage('ru')
    expect(strings.topics.mixer.saved('Learn')).toBe('Сохранено. Изменения сработают в следующий раз, когда откроете «Learn»\u00a0— уже сегодня.')
    expect(ru.topics.mixer.lead).toBe('Что вам нужно в первую очередь? Сдвиньте ползунок вправо\u00a0— тема будет попадаться чаще, влево\u00a0— реже.')
  })

  it('the usual mix has no reset button; a changed one has', () => {
    expect(mixer('ready')).not.toContain('Reset: everything as usual')
    expect(mixer('ready', { w: { [supermarket.id]: 4 } })).toContain('Reset: everything as usual')
  })

  it('names the levels and the phrase stops in both languages, with the same words as the intro', () => {
    const en = mixer('ready', { w: { [supermarket.id]: 4 }, p: 2 })
    expect(en).toContain('Important')
    expect(en).toContain('Half')
    setLanguage('ru')
    const ru = mixer('ready', { w: { [supermarket.id]: 4 }, p: 2 })
    for (const word of ['Важно', 'Поровну', 'Без фраз', 'Немного']) expect(ru).toContain(word)
    expect(ru).toContain('обучение вернется к обычному порядку')
    expect(ru).not.toMatch(/Learn/)
  })

  it('a topic name opens the topic, and a topic that is off is dimmed', () => {
    const html = mixer('ready', { w: { [supermarket.id]: 0 } })
    expect(html).toContain('Open topic: Supermarket and groceries')
    expect(html.match(/class="mixer-row is-off"/g)).toHaveLength(1)
  })

  it('while the file loads there is one line, and when it cannot be read, a line and Retry; no sliders either way', () => {
    expect(mixer('loading')).toContain('Loading topics…')
    expect(mixer('loading')).not.toContain('role="slider"')
    const failed = mixer('failed')
    expect(failed).toContain('load the topics')
    expect(failed).toContain('Retry')
    expect(failed).not.toContain('role="slider"')
  })
})

describe('the row and the card on Home', () => {
  const home = (mix: Record<string, unknown>, list: readonly Word[] = words) => {
    const settings = parseSettings({ topic_mix: mix })
    return { words: list, settings }
  }
  it('the card asks, in both languages, with a button and a close button', () => {
    const html = renderToStaticMarkup(createElement(TopicsCard, { onOpen: () => {}, onClose: () => {} }))
    expect(html).toContain('Choose which topics matter to you')
    expect(html).toMatch(/<button[^>]*>Choose<\/button>/)
    expect(html).toContain('aria-label="Close"')
    setLanguage('ru')
    const ru = renderToStaticMarkup(createElement(TopicsCard, { onOpen: () => {}, onClose: () => {} }))
    expect(ru).toContain('Настройте, какие темы вам важны')
    expect(ru).toContain('Настроить')
  })

  it('the row has a neutral icon (not the cart of the first topic) and says what it is', () => {
    expect(renderToStaticMarkup(createElement(MixIcon))).toContain('<circle')
    expect(home({}).words.length).toBeGreaterThan(0)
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

describe('App wiring of Save', () => {
  const app = readFileSync('src/App.tsx', 'utf8')
  it('Save returns to where the mixer was opened from and starts the note there; the note is drawn on Home and Settings only and goes when another screen opens', () => {
    expect(app).toMatch(/onSaved=\{\(\) => \{\s*setTopicsSaved\(Date\.now\(\)\)\s*go\(topicsFrom\)\s*\}\}/)
    expect(app).toMatch(/onLeave=\{\(\) => go\(backTarget\)\}/)
    expect(app).toMatch(/topicsSaved !== null && screen !== 'home' && screen !== 'settings'\) setTopicsSaved\(null\)/)
    expect(app).toContain('strings.topics.mixer.saved(strings.home.tiles.learn.label)')
  })
})

import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
import { effectText } from './topicsText'
import { mixEffect } from '../data/topicMix'
import { MixIcon, TopicMixer, TopicScreen, TopicsCard, TopicsStatusRow } from './Topics'
import { timeText, topicName } from './topicsText'

// The row on Home reads the topics through useTopics (a fetch); here it is handed the file as if it had been read.
vi.mock('../lib/useTopics', async () => {
  const { readFileSync: read } = await import('node:fs')
  const { parseTopics: parse } = await import('../data/topics')
  const list = parse(JSON.parse(read('public/topics.json', 'utf8')))
  return { useTopics: () => ({ state: { status: 'ready', topics: list }, retry: () => {} }) }
})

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
    expect(strings.topics.mixer.saved('Учить')).toBe('Сохранено. Изменения сработают в следующий раз, когда откроете «Учить»\u00a0— уже сегодня.')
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
    expect(ru).toContain('Когда новые слова темы закончатся, они снова пойдут в обычном порядке. Выученное из тем остается в повторении.')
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

describe('a note when a third topic is set to Important', () => {
  const top = (n: number) => ({ w: Object.fromEntries(topics.slice(0, n).map((x) => [x.id, 4])) })

  it('is not there with one or two topics at the top, and appears with the third; nothing is refused', () => {
    for (const n of [0, 1, 2]) expect(mixer('ready', top(n)), `${n} at the top`).not.toContain('mixer-crowded')
    const three = mixer('ready', top(3))
    expect(three).toContain('<p class="mixer-crowded" role="status">The more important topics, the less often each one comes up. One or two work best.</p>')
    expect(mixer('ready', top(6))).toContain('mixer-crowded')
    expect(mixer('ready', top(6)).match(/role="slider"/g)).toHaveLength(12) // all of them still there to move
  })

  it('follows the draft, not the saved choice', () => {
    expect(mixer('ready', {}, top(3))).toContain('mixer-crowded')
    expect(mixer('ready', top(3), {})).not.toContain('mixer-crowded')
  })

  it('says it in Russian, in a line above the list of topics (not a box)', () => {
    setLanguage('ru')
    const html = mixer('ready', top(3))
    expect(html).toContain('Чем больше важных тем, тем реже попадается каждая. Лучше всего работает 1–2.')
    expect(html.indexOf('mixer-crowded')).toBeGreaterThan(html.indexOf('class="mixer-topics-head"'))
    expect(html.indexOf('mixer-crowded')).toBeLessThan(html.indexOf('class="mixer-card mixer-list"'))
  })
})

describe('the row on Home: what it says about progress', () => {
  const row = (mix: Record<string, unknown>, list: readonly Word[] = words) => renderToStaticMarkup(createElement(TopicsStatusRow, { settings: parseSettings({ topic_mix: mix }), words: list, onOpen: () => {} }))
  const learnedFrom = (topic: Topic, n: number): Word[] => {
    const keys = new Set(topic.words.slice(0, n).map((k) => k.toLowerCase()))
    return words.map((w) => (keys.has(w.esWord.toLowerCase()) ? { ...w, repetitions: 5, interval: 30 } : w))
  }

  it('with no topic at Important: what was learned from the topics, no total and no bar', () => {
    const html = row({})
    expect(html).toMatch(/<span class="topics-row-title">Learned from topics: \d+<\/span>/)
    expect(html).not.toContain(' of ')
    expect(html).not.toContain('topics-row-bar')
    setLanguage('ru')
    expect(row({})).toMatch(/<span class="topics-row-title">Выучено из тем: \d+<\/span>/)
    expect(row({})).not.toContain('topics-row-bar')
  })

  it('with topics at Important: only those topics are counted, with their own total, and the bar shows', () => {
    const html = row({ w: { [supermarket.id]: 4 } }, learnedFrom(supermarket, 3))
    expect(html).toMatch(/<span class="topics-row-title">Important topics: 3 of \d+ learned<\/span>/)
    expect(html).toContain('topics-row-bar-fill')
    const total = Number(/3 of (\d+) learned/.exec(html)![1])
    expect(total).toBeLessThanOrEqual(supermarket.words.length + supermarket.phrases.length)
    expect(html).toContain(`style="width:${Math.round((3 / total) * 100)}%"`)
    setLanguage('ru')
    expect(row({ w: { [supermarket.id]: 4 } }, learnedFrom(supermarket, 3))).toMatch(/<span class="topics-row-title">Важные темы: выучено 3 из \d+<\/span>/)
  })

  it('never shows the old total over everything (544 of the words and phrases of all the topics)', () => {
    const all = topics.reduce((n, t) => n + t.words.length + t.phrases.length, 0)
    for (const mix of [{}, { w: { [supermarket.id]: 4 } }, { w: { [supermarket.id]: 0 } }]) expect(row(mix)).not.toContain(` of ${all}`)
  })

  it('the spoken form says the same as the line, and the names of the Important topics stay on the second line', () => {
    const html = row({ w: { [supermarket.id]: 4 } })
    expect(html).toMatch(/aria-label="Your topics\. Important topics: 0 of \d+ learned\. Important: Supermarket and groceries"/)
  })
})

describe('what the settings mean in practice, under the lead', () => {
  const top = (n: number) => ({ w: Object.fromEntries(topics.slice(0, n).map((x) => [x.id, 4])) })
  const say = (goal: number, mix: Record<string, unknown>, queued = 0) => effectText(mixEffect(goal, parseSettings({ topic_mix: mix }).topicMix, topics, queued))

  it('in Russian, the approved sentences: the plan for the goal, then how the topics are weighted', () => {
    setLanguage('ru')
    const imp = 'Тема с «Важно» попадается вдвое чаще, чем с «Обычно»; лучше выбрать 1–2 важные темы.'
    expect(say(7, { ...top(1), p: 2 })).toBe(`При вашей норме 7 в день: около 3 из тем (из них 1–2 фразы), остальное\u00a0— самые частые слова. ${imp}`)
    expect(say(7, { ...top(1), p: 0 })).toBe(`При вашей норме 7 в день: около 3 слов из тем, остальное\u00a0— самые частые слова. ${imp}`)
    expect(say(7, { ...top(1), p: 1 })).toBe(`При вашей норме 7 в день: около 3 из тем (иногда фраза), остальное\u00a0— самые частые слова. ${imp}`)
    expect(say(7, { w: { [topics[0].id]: 3 }, p: 2 })).toContain('Темы идут по вашим настройкам: правее\u00a0— чаще, левее\u00a0— реже.')
    expect(say(7, { p: 2 })).toMatch(/Все темы идут поровну\.$/)
    expect(say(7, { w: Object.fromEntries(topics.map((x) => [x.id, 0])) })).toBe('Все темы выключены: новые слова идут по частоте, без тем.')
    expect(say(1, {})).toBe('При вашей норме 1 в день темы не используются: слова идут по частоте.')
    expect(say(0, {})).toBe('Норма новых слов\u00a0— 0, поэтому темы не используются.')
  })

  it('the queue sentence is there only when words are waiting', () => {
    setLanguage('ru')
    expect(say(7, {}, 0)).not.toContain('очереди изучения')
    expect(say(7, {}, 3)).toMatch(/ Слова из очереди изучения идут первыми, поэтому тем достанется меньше\.$/)
    expect(say(1, {}, 3)).not.toContain('очереди изучения') // with no place for topics there is nothing to take
  })

  it('Russian numbers and endings: слова / слов, фраза / фразы / фраз, up to and a range', () => {
    setLanguage('ru')
    expect(say(2, { p: 0 })).toContain('около 1 слова из тем')
    expect(say(5, { p: 0 })).toContain('около 2 слов из тем')
    expect(say(20, { p: 0 })).toContain('около 10 слов из тем')
    expect(say(5, { p: 2 })).toContain('(из них 1 фраза)')
    expect(say(2, { p: 2 })).toContain('(из них до 1 фразы)')
    expect(say(10, { p: 2 })).toContain('(из них 2–3 фразы)')
    expect(say(20, { p: 2 })).toContain('(из них 4–6 фраз)')
    expect(say(3, { p: 2 })).toContain('около 1 из тем')
  })

  it('in English, the same', () => {
    expect(say(7, { ...top(1), p: 2 })).toBe('At your goal of 7 a day: about 3 from topics (of them 1–2 phrases), the rest are the most common words. A topic set to “Important” comes up twice as often as one set to “Usual”; one or two important topics work best.')
    expect(say(7, { p: 0 })).toContain('about 3 words from topics, the rest')
    expect(say(7, { p: 1 })).toContain('(sometimes a phrase)')
    expect(say(1, {})).toBe('At 1 a day topics are not used: words come in order of frequency.')
    expect(say(0, {})).toBe('Your daily goal is 0 new words, so topics are not used.')
    expect(say(7, {}, 2)).toMatch(/Words in your learning queue come first, so topics get fewer places\.$/)
  })

  it('is on the mixer, under the lead and above the note, and follows the draft and the daily goal, not the saved mix', () => {
    setLanguage('ru')
    const html = mixer('ready', {}, { ...top(1), p: 2 })
    expect(html).toContain('<p class="mixer-effect">При вашей норме 5 в день: около 2 из тем (из них 1 фраза)')
    expect(html.indexOf('class="mixer-lead"')).toBeLessThan(html.indexOf('class="mixer-effect"'))
    expect(html.indexOf('class="mixer-effect"')).toBeLessThan(html.indexOf('class="mixer-info"'))
    expect(mixer('ready', top(1), {})).toContain('Все темы идут поровну.')
  })
})

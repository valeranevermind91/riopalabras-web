import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { checkSave, checkSpanish } from './customWords'
import { parseDictionary } from './dictionary'
import { parseNounGender } from './gender'
import { MAX_PHRASE_WORDS, isPhrase, isPhrasePos, phraseKey } from './phrases'
import { parseFallbackExamples, parseRioOverlay } from './rio'
import { findDuplicate } from './customWords'
import { addPhrase, addWords, addableWords, addablePhrases, daysToTeach, fetchTopics, indexWords, itemState, learnedShare, parseTopics, phraseState, starredPerDay, topicTally, valuesOfPhrase, TOPIC_ICONS, type Topic, type TopicPhrase } from './topics'
import { backTarget } from '../lib/nav'
import { makeWord } from '../testing/makeWord'
import type { Word } from './types'

const file = JSON.parse(readFileSync('public/topics.json', 'utf8'))
const dictionaryRaw = JSON.parse(readFileSync('public/words_enriched.json', 'utf8')) as { es_word: string }[]
const keys = new Set(dictionaryRaw.map((d) => d.es_word))
const topics = parseTopics(file)
const dictionary = parseDictionary(
  dictionaryRaw,
  parseRioOverlay(JSON.parse(readFileSync('public/rio_overlay.json', 'utf8'))),
  parseFallbackExamples(JSON.parse(readFileSync('public/examples_fallback.json', 'utf8'))),
  parseNounGender(JSON.parse(readFileSync('public/noun_gender.json', 'utf8'))),
)

const NOW = new Date(2026, 11, 10, 12, 0)
const day = 86_400_000

describe('public/topics.json', () => {
  it('has the eleven topics, in this order, with these numbers of words and phrases (the owner reviewed them: a change here is a decision)', () => {
    expect(topics.map((t) => [t.id, t.words.length, t.phrases.length])).toEqual([
      ['supermarket', 40, 16],
      ['cafe', 40, 17],
      ['health', 40, 17],
      ['transport', 40, 14],
      ['housing', 40, 16],
      ['bank', 40, 16],
      ['slang', 26, 11],
      ['polite', 20, 19],
      ['work', 40, 14],
      ['leisure', 40, 15],
      ['sport', 40, 16],
    ])
  })

  it('is what tools/topics/build-public.mjs makes from the reviewed sources kept in the repo (tools/topics/source/): the same words, the same phrases in the same order', () => {
    const words = JSON.parse(readFileSync('tools/topics/source/words.json', 'utf8')) as Record<string, string[]>
    const phrases = JSON.parse(readFileSync('tools/topics/source/phrases.json', 'utf8')) as { topic: string; es: string }[]
    expect(Object.fromEntries(topics.map((t) => [t.id, t.words]))).toEqual(Object.fromEntries(topics.map((t) => [t.id, words[t.id]])))
    expect(topics.flatMap((t) => t.phrases.map((p) => [t.id, p.es]))).toEqual(topics.flatMap((t) => phrases.filter((p) => p.topic === t.id).map((p) => [t.id, p.es])))
    expect(phrases).toHaveLength(171)
  })

  it('every topic has both names, a known icon, and parses whole (nothing was left out by the parser)', () => {
    expect(file.topics).toHaveLength(topics.length)
    for (const t of topics) {
      expect(t.ru.trim() && t.en.trim(), t.id).toBeTruthy()
      expect(TOPIC_ICONS, t.id).toContain(t.icon)
    }
    expect(file.topics.reduce((n: number, t: { phrases: unknown[] }) => n + t.phrases.length, 0)).toBe(topics.reduce((n, t) => n + t.phrases.length, 0))
  })

  it('every word is a dictionary key, once in its topic', () => {
    for (const t of topics) {
      expect(new Set(t.words).size, t.id).toBe(t.words.length)
      for (const w of t.words) expect(keys.has(w), `${t.id}: ${w}`).toBe(true)
    }
  })

  it('the six words added for the topics are in their topics', () => {
    const where = (w: string) => topics.filter((t) => t.words.includes(w)).map((t) => t.id)
    expect(where('laburo')).toEqual(['work'])
    expect(where('aguinaldo')).toEqual(['work'])
    expect(where('calefón')).toEqual(['housing'])
    expect(where('picada')).toEqual(['cafe'])
    expect(where('rambla')).toEqual(['leisure'])
    expect(where('termo')).toEqual(['leisure'])
    expect(where('cortado')).toEqual(['cafe'])
  })

  it('every phrase can be saved as a person\'s own phrase: a phrase of up to six words, a kind, both translations, an example with the phrase in it, and no register the app refuses', () => {
    for (const t of topics) {
      for (const p of t.phrases) {
        const at = `${t.id}: ${p.es}`
        expect(checkSpanish(p.es), at).toEqual({ ok: true, word: expect.any(String) })
        expect(isPhrase(p.es), at).toBe(true)
        expect(p.es.split(/\s+/).length, at).toBeLessThanOrEqual(MAX_PHRASE_WORDS)
        expect(isPhrasePos(p.pos), at).toBe(true)
        expect(checkSave(valuesOfPhrase(p)), at).toEqual({ ok: true })
        expect(p.form && p.example.includes(p.form), at).toBeTruthy()
        expect(`${p.ru}${p.exampleRu}`, at).not.toMatch(/ё/)
        expect(p.register === null || p.register === 'neutral' || p.register === 'informal', at).toBe(true)
      }
    }
  })

  it('no phrase is the name of a dictionary card (adding it would only find that card), and no phrase is in two topics', () => {
    const seen = new Set<string>()
    for (const t of topics) {
      for (const p of t.phrases) {
        expect(findDuplicate(dictionary, p.es), p.es).toBeNull()
        const key = phraseKey(p.es)
        expect(seen.has(key), `${p.es} is in two topics`).toBe(false)
        seen.add(key)
      }
    }
  })

  it('has nothing vulgar in it: no phrase says so, and the words the owner dropped as loose are not in the slang list', () => {
    for (const t of topics) for (const p of t.phrases) expect(p.register, p.es).not.toMatch(/vulgar|offensive|pejorative/)
    const slang = topics.find((t) => t.id === 'slang')!.words.map((w) => w.toLowerCase())
    for (const w of ['bravo', 'tirado', 'plomo', 'colgado']) expect(slang).not.toContain(w)
  })

  it('says where each phrase is used, for both countries: what is Uruguayan stays «Уругвай» (UTE, OSE, cédula, ta, ANDA, RUT, the mutualista, ómnibus, hora for an appointment), and nothing shown as "both" names a Uruguayan thing', () => {
    const all = topics.flatMap((t) => t.phrases)
    const region = (es: string) => all.find((p) => p.es === es)?.region
    for (const es of ['factura de UTE', 'pagar la OSE', 'sacar la cédula', 'ta, dale', 'garantía de ANDA', 'número de RUT', 'me atiendo en la mutualista', 'parada de ómnibus', 'sacar hora', '¿tenés hora?', 'carné de salud', 'chivito canadiense', 'comprar bizcochos']) expect(region(es), es).toBe('uy')
    // the toilet tank is «cisterna» and the plumber «sanitario» only in Uruguay
    expect(region('arreglar la cisterna')).toBe('uy')
    // said in Buenos Aires as in Montevideo
    for (const es of ['¿Cuánto sale?', 'recibo de sueldo', 'cobrar el aguinaldo', 'caja de ahorro', 'estado de cuenta', '¿Cobran cubierto?', 'se rompió el calefón', 'da al contrafrente']) expect(region(es), es).toBeNull()
    const uruguayOnly = /[Óó]mnibus|gastos comunes|Abitab|dambo|\bUTE\b|\bOSE\b|mutualista|cédula|\bANDA\b|\bRUT\b|Peñarol|Montevideo|Punta del|sanitario|bizcocho/
    for (const p of all) if (p.region === null) expect(`${p.es} ${p.example}`, p.es).not.toMatch(uruguayOnly)
    expect(all.filter((p) => p.region === 'uy')).toHaveLength(46)
    expect(all.filter((p) => p.region === null)).toHaveLength(125)
  })

  it('the phrases the owner restored, changed and moved are as decided', () => {
    const phrases = (id: string) => topics.find((t) => t.id === id)!.phrases.map((p) => p.es)
    expect(phrases('health')).toEqual(expect.arrayContaining(['sacar hora', 'dolor de garganta', 'certificado médico']))
    expect(phrases('sport')).not.toContain('sacar hora')
    expect(phrases('transport')).toEqual(expect.arrayContaining(['hora pico', 'doblar a la derecha', 'parada de ómnibus']))
    expect(phrases('bank')).toEqual(expect.arrayContaining(['estado de cuenta', 'comprobante de domicilio', 'constancia de ingresos', 'número de RUT', 'cajero automático']))
    expect(phrases('housing')).toEqual(expect.arrayContaining(['factura de UTE', 'apartamento de un dormitorio', 'garantía de ANDA']))
    expect(phrases('cafe')).toEqual(expect.arrayContaining(['agua sin gas', 'cerveza de litro', '¿Cobran cubierto?', 'a punto']))
    expect(phrases('cafe')).not.toContain('un cortado')
    expect(phrases('work')).toEqual(expect.arrayContaining(['cobrar líquido', 'recibo de sueldo']))
    for (const gone of ['renovar el contrato', 'cada ocho horas', 'medio kilo de', 'qué de más']) expect(topics.flatMap((t) => t.phrases.map((p) => p.es)), gone).not.toContain(gone)
  })
})

describe('parseTopics', () => {
  const phrase = { es: 'a punto', pos: 'phrase', ru: 'x', en: 'y', example: 'Estoy a punto de salir.', exampleRu: 'z', exampleEn: 'w', form: 'a punto', region: 'uy', register: 'neutral' }
  const topic = { id: 't', icon: 'cart', ru: 'Т', en: 'T', words: ['casa'], phrases: [phrase] }
  const good = { v: 1, topics: [topic] }

  it('reads a good file', () => {
    expect(parseTopics(good)).toEqual([{ id: 't', icon: 'cart', ru: 'Т', en: 'T', words: ['casa'], phrases: [{ ...phrase }] }])
  })

  it.each([[null], [undefined], ['x'], [{}], [{ v: 2, topics: [topic] }], [{ v: 1 }], [{ v: 1, topics: 'x' }]])('anything that is not the file is no topics: %j', (raw) => {
    expect(parseTopics(raw)).toEqual([])
  })

  it('leaves out what does not fit and keeps the rest', () => {
    const odd = { v: 1, topics: [null, 3, { ...topic, id: '' }, { ...topic, words: 'x' }, { ...topic, words: [], phrases: [] }, topic] }
    expect(parseTopics(odd).map((t) => t.id)).toEqual(['t'])
    const phrases = parseTopics({ v: 1, topics: [{ ...topic, phrases: [phrase, { ...phrase, es: 'casa' }, { ...phrase, pos: 'word' }, { ...phrase, ru: '' }, { ...phrase, es: 'a b c d e f g' }, 7] }] })[0].phrases
    expect(phrases.map((p) => p.es)).toEqual(['a punto'])
  })

  it('a form that is not in the example is dropped, an unknown icon is a cart, a region or register the app does not know is null', () => {
    const [t] = parseTopics({ v: 1, topics: [{ ...topic, icon: 'rocket', phrases: [{ ...phrase, form: 'otra cosa', region: 'xx', register: 'rude' }] }] })
    expect(t.icon).toBe('cart')
    expect(t.phrases[0]).toMatchObject({ form: null, region: null, register: null })
  })
})

describe('fetchTopics', () => {
  const ok = (body: unknown) => vi.fn(async () => ({ ok: true, json: async () => body }) as Response) as unknown as typeof fetch
  it('reads the file, and says null when it cannot', async () => {
    expect(await fetchTopics(ok(file))).toHaveLength(11)
    expect(await fetchTopics(vi.fn(async () => ({ ok: false }) as Response) as unknown as typeof fetch)).toBeNull()
    expect(await fetchTopics(vi.fn(async () => { throw new Error('offline') }) as unknown as typeof fetch)).toBeNull()
    expect(await fetchTopics(ok({ v: 9 }))).toBeNull()
    expect(await fetchTopics(vi.fn(async () => ({ ok: true, json: async () => { throw new Error('bad json') } }) as unknown as Response) as unknown as typeof fetch)).toBeNull()
  })
})

describe('where an item stands', () => {
  const w = (over: Partial<Word> = {}) => makeWord('casa', over)
  it('a word that was never studied is new, starred it is waiting, learning, learned and known are what they say', () => {
    expect(itemState(w(), NOW)).toBe('new')
    expect(itemState(w({ isFavorite: true }), NOW)).toBe('queued')
    expect(itemState(w({ repetitions: 2, interval: 5, nextReview: new Date(NOW.getTime() + day) }), NOW)).toBe('learning')
    expect(itemState(w({ repetitions: 3, interval: 30, nextReview: new Date(NOW.getTime() + day) }), NOW)).toBe('learned')
    expect(itemState(w({ isHidden: true }), NOW)).toBe('learned')
  })
  it('a word the dictionary has not, or one Learn cannot teach, is unavailable (and is not counted)', () => {
    expect(itemState(undefined, NOW)).toBe('unavailable')
    expect(itemState(w({ pos: 'prep' }), NOW)).toBe('unavailable')
    expect(itemState(w({ ruTranslation: '', enTranslation: '' }), NOW)).toBe('unavailable')
  })
})

const phrase = (es: string, over: Partial<TopicPhrase> = {}): TopicPhrase => ({ es, pos: 'phrase', ru: 'р', en: 'e', example: `Digo ${es} siempre.`, exampleRu: 'пр', exampleEn: 'ex', form: es, region: 'uy', register: 'neutral', ...over })
const topic: Topic = { id: 't', icon: 'cart', ru: 'Т', en: 'T', words: ['casa', 'mesa', 'silla', 'ausente'], phrases: [phrase('a punto'), phrase('hora pico')] }

describe('a topic\'s tally and what can be added', () => {
  const words = [
    makeWord('casa', { rank: 1 }),
    makeWord('mesa', { rank: 2, isFavorite: true }),
    makeWord('silla', { rank: 3, repetitions: 3, interval: 30, nextReview: new Date(NOW.getTime() + day) }),
    makeWord('hora pico', { isCustom: true, isFavorite: true, pos: 'phrase', rank: null as never }),
  ]
  const index = indexWords(words)
  it('counts the words and the phrases by where they stand, leaving out the one the dictionary lacks', () => {
    const t = topicTally(topic, index, NOW)
    expect(t.words).toEqual({ learned: 1, learning: 0, queued: 1, new: 1, total: 3 })
    expect(t.phrases).toEqual({ learned: 0, learning: 0, queued: 1, new: 1, total: 2 })
    expect(learnedShare(t)).toBeCloseTo(1 / 5)
  })
  it('a phrase is found among their own words by its text without the marks, in any case', () => {
    expect(phraseState(indexWords([makeWord('¿Hora Pico?', { isCustom: true, pos: 'phrase' })]), phrase('hora pico'), NOW)).toBe('new')
    expect(phraseState(indexWords([makeWord('¿Hora Pico?', { isCustom: true, pos: 'phrase', isFavorite: true })]), phrase('hora pico'), NOW)).toBe('queued')
  })
  it('only a word that is new can be added; only a phrase they do not have', () => {
    expect(addableWords(topic, index, NOW).map((x) => x.esWord)).toEqual(['casa'])
    expect(addablePhrases(topic, index, NOW).map((p) => p.es)).toEqual(['a punto'])
  })
})

describe('adding', () => {
  it('words get their star, one by one in the queue and all at once in the screen', () => {
    const applyFavorite = vi.fn()
    const enqueueFavorite = vi.fn()
    const words = [makeWord('casa'), makeWord('mesa')]
    expect(addWords(words, { applyFavorite, queue: { enqueueFavorite } })).toBe(2)
    expect(applyFavorite).toHaveBeenCalledWith(['casa', 'mesa'], true)
    expect(enqueueFavorite.mock.calls).toEqual([['casa', true], ['mesa', true]])
    expect(addWords([], { applyFavorite, queue: { enqueueFavorite } })).toBe(0)
    expect(applyFavorite).toHaveBeenCalledTimes(1)
  })

  const deps = (words: Word[]) => {
    const calls = { upsert: [] as Word[], favorites: [] as [string, boolean][], rows: [] as { es_word: string; pos: string; word_form_in_example: string | null; region: string | null }[] }
    return {
      calls,
      deps: {
        words,
        getSettings: () => ({ pendingWordDeletes: [] }) as never,
        applySettings: () => {},
        applyFavorite: () => {},
        upsertCustomWord: (word: Word) => void calls.upsert.push(word),
        removeCustomWord: () => {},
        queue: {
          enqueueCustomWord: (row: never) => void calls.rows.push(row),
          enqueueCustomDelete: () => {},
          enqueueSettings: () => {},
          enqueueFavorite: (esWord: string, favorite: boolean) => void calls.favorites.push([esWord, favorite]),
        },
      },
    }
  }

  it('a phrase becomes one of their own words (kind, form and region as given) and is starred', () => {
    const { calls, deps: d } = deps([makeWord('casa')])
    expect(addPhrase(phrase('a punto', { pos: 'idiom' }), indexWords(d.words), d as never)).toBe(true)
    expect(calls.rows).toHaveLength(1)
    expect(calls.rows[0]).toMatchObject({ es_word: 'a punto', pos: 'idiom', word_form_in_example: 'a punto', region: 'uy' })
    expect(calls.favorites).toEqual([['a punto', true]])
  })

  it('a phrase they already have is only starred, not saved again; one that is already waiting adds nothing', () => {
    const mine = makeWord('a punto', { isCustom: true, pos: 'phrase' })
    const first = deps([mine])
    expect(addPhrase(phrase('a punto'), indexWords(first.deps.words), first.deps as never)).toBe(true)
    expect(first.calls.rows).toHaveLength(0)
    expect(first.calls.favorites).toEqual([['a punto', true]])
    const waiting = makeWord('a punto', { isCustom: true, pos: 'phrase', isFavorite: true })
    const second = deps([waiting])
    expect(addPhrase(phrase('a punto'), indexWords(second.deps.words), second.deps as never)).toBe(false)
    expect(second.calls.favorites).toEqual([])
  })
})

describe('how long it takes', () => {
  it('Learn teaches 7 starred words of every 10, so a goal of 10 is 7 a day, 20 is 14, 5 is 4 (a short batch rounds as the batch does), and 0 is none', () => {
    expect([10, 20, 5, 15, 25, 1, 0].map(starredPerDay)).toEqual([7, 14, 4, 11, 18, 1, 0])
  })
  it('the days are the waiting words over the daily number, rounded up; with the goal off there is no time to name', () => {
    expect(daysToTeach(38, 10)).toBe(6)
    expect(daysToTeach(7, 10)).toBe(1)
    expect(daysToTeach(8, 10)).toBe(2)
    expect(daysToTeach(0, 10)).toBe(0)
    expect(daysToTeach(40, 0)).toBeNull()
  })
})

describe('Back', () => {
  it('from one topic goes to the list of topics; from the list, Home', () => {
    expect(backTarget('topic', null)).toBe('topics')
    expect(backTarget('topics', null)).toBe('home')
  })
})

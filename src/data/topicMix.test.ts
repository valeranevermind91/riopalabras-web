import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addCustomWord } from './customWords'
import { parseDictionary } from './dictionary'
import { createBatchKeeper, markKnown, selectLearnBatch, undoKnown, type LearnBatch } from './learn'
import { spreadPhrases } from './learnPick'
import { isPhrase } from './phrases'
import { makeWord } from '../testing/makeWord'
import { applyFavoriteFlag, applyHiddenFlag, applyProgressUpdates, applySettingsPatch } from './mutations'
import { parseSettings } from './settings'
import { previewLearnBatch, previewLine } from './learnPreview'
import {
  MIX_WEIGHTS,
  drawTopicItems,
  prepareTopicPool,
  PHRASE_SHARES,
  TOPIC_MIX_KEY,
  USUAL_MIX,
  isUsualMix,
  lanePlan,
  mixEffect,
  parseTopicMix,
  pickTopicItems,
  positionOf,
  priorityTopics,
  topicMixPatch,
  topicProgress,
  topicSlots,
  weightOf,
  withPhrase,
  withPosition,
  type TopicMix,
} from './topicMix'
import { itemState, indexWords, parseTopics, valuesOfPhrase, wordOf } from './topics'
import type { ProgressUpdate, Word } from './types'
import { getLearnPool } from './stats'
import { wordKey } from './words'
import { starredSlots } from './starred'

const dictionary = parseDictionary(JSON.parse(readFileSync('public/words_enriched.json', 'utf8')))
const topics = parseTopics(JSON.parse(readFileSync('public/topics.json', 'utf8')))
const NOW = new Date(2026, 11, 10, 12, 0)

const ids = topics.map((t) => t.id)
const mixOf = (positions: Record<string, number>, phrase = 1): TopicMix => ({ positions, phrase })
const topicOfWord = (w: Word) => topics.find((t) => t.words.some((k) => wordKey(k) === wordKey(w.esWord)))?.id ?? null
const topicOfPhrase = (esWord: string) => topics.find((t) => t.phrases.some((p) => wordKey(p.es) === wordKey(esWord)))?.id ?? null

describe('the stored mix', () => {
  it('is the usual one when nothing, or nothing valid, is stored', () => {
    for (const bad of [undefined, null, 5, 'x', [], { w: 3 }, { w: [1] }, { p: 9 }, { w: { health: 7, bank: 1.5, cafe: 'x' } }]) {
      const mix = parseTopicMix(bad)
      expect(isUsualMix(mix), JSON.stringify(bad)).toBe(true)
    }
  })

  it('keeps the positions that are not the middle, clamps nothing it does not understand, and ignores a stored middle', () => {
    expect(parseTopicMix({ w: { health: 4, bank: 0, cafe: 2, work: 3, leisure: 1, junk: 9 }, p: 2 })).toEqual({ positions: { health: 4, bank: 0, work: 3, leisure: 1 }, phrase: 2 })
  })

  it('is written as an object that says "seen" even when it is the usual mix, and carries only what is not usual', () => {
    expect(topicMixPatch(USUAL_MIX)).toEqual({ [TOPIC_MIX_KEY]: {} })
    expect(topicMixPatch(withPhrase(withPosition(withPosition(USUAL_MIX, 'health', 4), 'sport', 0), 0))).toEqual({ [TOPIC_MIX_KEY]: { w: { health: 4, sport: 0 }, p: 0 } })
    const m = withPosition(withPosition(USUAL_MIX, 'health', 4), 'health', 2)
    expect(m.positions).toEqual({}) // back to the middle leaves no trace
  })

  it('is read from the settings blob', () => {
    expect(parseSettings({ topic_mix: { w: { health: 4 } } }).topicMix).toEqual({ positions: { health: 4 }, phrase: 1 })
    expect(parseSettings({}).topicMix).toEqual(USUAL_MIX)
  })

  it('maps five positions to the weights off / half / one / one and a half / two, and one topic at priority is twice as likely as one in the middle', () => {
    expect(MIX_WEIGHTS).toEqual([0, 0.5, 1, 1.5, 2])
    expect(PHRASE_SHARES).toEqual([0, 0.25, 0.5])
    const mix = mixOf({ health: 4 })
    expect(weightOf(mix, 'health') / weightOf(mix, 'bank')).toBe(2)
    expect(positionOf(mix, 'bank')).toBe(2)
    expect(priorityTopics(topics, mix).map((t) => t.id)).toEqual(['health'])
  })
})

describe('the topic lane of a batch', () => {
  const pool = prepareTopicPool(topics, dictionary, NOW)
  const pick = (mix: TopicMix, slots: number, seed: string, words: readonly Word[] = dictionary) => (words === dictionary ? drawTopicItems(pool, mix, slots, seed) : pickTopicItems({ topics, mix, words, slots, seed, now: NOW }))

  it('is half the batch, rounded down', () => {
    expect([1, 2, 3, 5, 10].map(topicSlots)).toEqual([0, 1, 1, 2, 5])
  })

  it('draws exactly the slots it is given, each item once, words that exist and phrases that do not yet, the same on every run', () => {
    const a = pick(USUAL_MIX, 5, 'seed-1')
    expect(a.items).toHaveLength(5)
    expect(new Set(a.items.map((w) => wordKey(w.esWord))).size).toBe(5)
    expect(pick(USUAL_MIX, 5, 'seed-1').items.map((w) => w.esWord)).toEqual(a.items.map((w) => w.esWord))
    for (const w of a.items) {
      if (a.drafts.has(wordKey(w.esWord))) expect(wordOf(indexWords(dictionary), w.esWord)).toBeUndefined()
      else expect(itemState(w, NOW)).toBe('new')
    }
  })

  it('gives the phrases their share of the slots over many days: none, a quarter, a half', () => {
    const phrasesIn = (phrase: number) => {
      let n = 0
      const days = 400
      for (let d = 0; d < days; d++) n += pick(mixOf({}, phrase), 5, `d${d}`).drafts.size
      return n / (days * 5)
    }
    expect(phrasesIn(0)).toBe(0)
    expect(phrasesIn(1)).toBeGreaterThan(0.22)
    expect(phrasesIn(1)).toBeLessThan(0.28)
    expect(phrasesIn(2)).toBeGreaterThan(0.46)
    expect(phrasesIn(2)).toBeLessThan(0.54)
  })

  it('draws a topic at priority twice as often as one in the middle, and never a topic that is off', () => {
    const mix = mixOf({ health: 4, sport: 0 })
    const count: Record<string, number> = {}
    for (let d = 0; d < 1500; d++) {
      for (const w of pick(mix, 5, `d${d}`).items) {
        const t = topicOfWord(w) ?? topicOfPhrase(w.esWord)
        if (t) count[t] = (count[t] ?? 0) + 1
      }
    }
    expect(count.sport ?? 0).toBe(0)
    const middle = ids.filter((id) => id !== 'health' && id !== 'sport')
    const avg = middle.reduce((n, id) => n + (count[id] ?? 0), 0) / middle.length
    expect(count.health / avg).toBeGreaterThan(1.75)
    expect(count.health / avg).toBeLessThan(2.25)
  })

  it('takes a topic\'s items in its own order, most useful first, and leaves out what the person has met', () => {
    const mix = mixOf({ health: 4 }, 0)
    const first = pick(mix, 1, 'x', dictionary)
    const t = topicOfWord(first.items[0])
    expect(t).not.toBeNull()
    const topic = topics.find((x) => x.id === t)!
    expect(wordKey(first.items[0].esWord)).toBe(wordKey(topic.words.find((k) => wordOf(indexWords(dictionary), k) && itemState(wordOf(indexWords(dictionary), k), NOW) === 'new' && !topics.slice(0, topics.indexOf(topic)).some((o) => o.words.includes(k)))!))
    // the first word is learned: the next draw of that topic is the second
    const learned = dictionary.map((w) => (w.esWord === first.items[0].esWord ? { ...w, repetitions: 1 } : w))
    const after = pick(mix, 1, 'x', learned)
    expect(after.items[0].esWord).not.toBe(first.items[0].esWord)
  })

  it('when the chosen topics run out the slots stay empty (the frequency picks take them), and when phrases run out the words fill in', () => {
    const only = mixOf(Object.fromEntries(ids.filter((id) => id !== 'polite').map((id) => [id, 0])), 2) // only "polite" is on, half phrases
    const all = pick(only, 40, 'big')
    const politeTopic = topics.find((t) => t.id === 'polite')!
    expect(all.items.length).toBeGreaterThan(politeTopic.phrases.length) // the phrases ran out and words filled in
    expect(all.items.length).toBeLessThanOrEqual(politeTopic.words.length + politeTopic.phrases.length)
    expect(all.items.length).toBeLessThan(40)
    const everything = mixOf(Object.fromEntries(ids.map((id) => [id, 0])))
    expect(pick(everything, 5, 'none').items).toEqual([])
  })

  it('does not draw a phrase twice or a word that two topics share', () => {
    const picked = pick(USUAL_MIX, 40, 'wide')
    const keys = picked.items.map((w) => wordKey(w.esWord))
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('uses the person\'s own copy of a phrase they already have, not a draft', () => {
    const phrase = topics[0].phrases[0]
    const own: Word[] = []
    addCustomWord(valuesOfPhrase(phrase), {
      words: dictionary,
      getSettings: () => parseSettings({}),
      applySettings: () => {},
      applyFavorite: () => {},
      upsertCustomWord: (w) => void own.push(w),
      removeCustomWord: () => {},
      queue: { enqueueCustomWord: () => {}, enqueueCustomDelete: () => {}, enqueueSettings: () => {}, enqueueFavorite: () => {} },
    })
    expect(own).toHaveLength(1)
    const words = [...dictionary, own[0]]
    const mix = mixOf(Object.fromEntries(ids.map((id) => [id, id === topics[0].id ? 4 : 0])), 2)
    const picked = pick(mix, 30, 'own', words)
    expect(picked.items.some((w) => wordKey(w.esWord) === wordKey(phrase.es))).toBe(true)
    expect(picked.drafts.has(wordKey(phrase.es))).toBe(false)
  })
})

// ---- inside Learn ----

function sitting(raw: Record<string, unknown> = {}, startWords: readonly Word[] = dictionary) {
  let words: readonly Word[] = startWords
  let settings = parseSettings({ daily_new_word_limit: 10, ...raw })
  const order: string[] = []
  const queue = {
    enqueueBatch: (updates: readonly ProgressUpdate[]) => {
      order.push(`batch:${updates.map((u) => u.esWord).join(',')}`)
      return { saved: () => true }
    },
    enqueueFavorite: (esWord: string, favorite: boolean) => void order.push(`star:${esWord}:${favorite}`),
    enqueueHidden: (esWord: string, hidden: boolean) => void order.push(`hide:${esWord}:${hidden}`),
    enqueueCustomWord: (row: { es_word: string }) => void order.push(`custom:${row.es_word}`),
    enqueueCustomDelete: () => {},
    enqueueSettings: () => {},
  }
  const applyFavorite = (esWords: readonly string[], favorite: boolean) => void (words = applyFavoriteFlag(words, esWords, favorite))
  const deps = {
    queue,
    getSettings: () => settings,
    getWords: () => words,
    applyProgress: (updates: readonly ProgressUpdate[]) => void (words = applyProgressUpdates(words, updates)),
    applySettings: (patch: Record<string, unknown>) => void (settings = applySettingsPatch(settings, patch)),
    applyFavorite,
    saveDraft: (phrase: Parameters<typeof valuesOfPhrase>[0]) =>
      addCustomWord(
        valuesOfPhrase(phrase),
        { words, getSettings: () => settings, applySettings: (p) => void (settings = applySettingsPatch(settings, p)), applyFavorite, upsertCustomWord: (w) => void (words = [...words, w]), removeCustomWord: () => {}, queue },
        { star: false },
      ),
  }
  const knownDeps = { queue, applyHidden: (esWords: readonly string[], hidden: boolean) => void (words = applyHiddenFlag(words, esWords, hidden)), applyFavorite }
  const keeper = createBatchKeeper(deps)
  let batch: LearnBatch = selectLearnBatch(words, settings, NOW, topics)
  return {
    keeper,
    order,
    words: () => words,
    settings: () => settings,
    batch: () => batch,
    reach: (i: number) => keeper.reach(batch, i),
    hide: (i: number) => {
      batch = markKnown(batch, i, knownDeps)
      keeper.reach(batch, Math.min(i, batch.words.length - 1))
    },
    undo: () => {
      batch = undoKnown(batch, knownDeps)
    },
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => {
  vi.useRealTimers()
})

describe('Learn with the topics', () => {
  it('without the topics (the flag is off) the batch is exactly what it was', () => {
    const settings = parseSettings({ daily_new_word_limit: 10, [TOPIC_MIX_KEY]: { w: { health: 4 } } })
    const a = selectLearnBatch(dictionary, settings, NOW)
    const b = selectLearnBatch(dictionary, settings, NOW, null)
    expect(b.words.map((w) => w.esWord)).toEqual(a.words.map((w) => w.esWord))
    expect(a.drafts.size).toBe(0)
  })

  it('takes half the batch from the topics and leaves the other half to the frequency order', () => {
    const s = sitting()
    const words = s.batch().words
    expect(words).toHaveLength(10)
    const fromTopics = words.filter((w) => topicOfWord(w) !== null || topicOfPhrase(w.esWord) !== null)
    expect(fromTopics.length).toBeGreaterThanOrEqual(5)
    const without = selectLearnBatch(dictionary, parseSettings({ daily_new_word_limit: 10 }), NOW)
    // the frequency half is the same one the batch had before the topics, as far as the topics do not take its words
    const stable = without.words.filter((w) => !s.batch().words.some((x) => x.esWord === w.esWord))
    expect(stable.length).toBeLessThanOrEqual(5)
  })

  it('stars lead first, within their own cap, and the topics take the room that is left', () => {
    const star = getLearnPool(dictionary).slice(0, 40).map((w) => w.esWord)
    let words: readonly Word[] = dictionary
    words = applyFavoriteFlag(words, star, true)
    const batch = selectLearnBatch(words, parseSettings({ daily_new_word_limit: 10 }), NOW, topics)
    const starred = batch.words.filter((w) => w.isFavorite)
    expect(starred).toHaveLength(starredSlots(10)) // seven: all the lead there is, so no topic item
    expect(batch.drafts.size + batch.words.filter((w) => topicOfWord(w) && !w.isFavorite).length).toBeLessThanOrEqual(10 - starredSlots(10))
    const few = applyFavoriteFlag(dictionary, star.slice(0, 2), true)
    const mixed = selectLearnBatch(few, parseSettings({ daily_new_word_limit: 10 }), NOW, topics)
    expect(mixed.words.filter((w) => w.isFavorite)).toHaveLength(2)
    expect(mixed.words.length).toBe(10)
  })

  it('shows a topic phrase without saving it, and saves it as the person\'s own word the moment its card is reached, before its progress', () => {
    const settings = { topic_mix: { p: 2, w: Object.fromEntries(ids.map((id) => [id, id === 'polite' ? 4 : 0])) } }
    const s = sitting(settings)
    const batch = s.batch()
    expect(batch.drafts.size).toBeGreaterThan(0)
    const [draftKey, phrase] = [...batch.drafts][0]
    const index = batch.words.findIndex((w) => wordKey(w.esWord) === draftKey)
    expect(index).toBeGreaterThanOrEqual(0)
    expect(s.words().some((w) => wordKey(w.esWord) === draftKey)).toBe(false) // not before
    s.reach(index)
    const mine = s.words().find((w) => wordKey(w.esWord) === draftKey)!
    expect(mine).toBeDefined()
    expect(mine.repetitions).toBe(1) // learned, due tomorrow
    expect(mine.isFavorite).toBe(false) // saved without the star
    expect(mine.esWord).toBe(phrase.es)
    const custom = s.order.findIndex((e) => e === `custom:${phrase.es}`)
    const progress = s.order.findIndex((e) => e.startsWith('batch:') && e.includes(phrase.es))
    expect(custom).toBeGreaterThanOrEqual(0)
    expect(custom).toBeLessThan(progress) // the word is queued before its progress
    s.reach(index) // again: saved once
    expect(s.order.filter((e) => e === `custom:${phrase.es}`)).toHaveLength(1)
  })

  it('"Already know it" on a topic pick hides it and does not star anything; Undo does not star it either', () => {
    const s = sitting({ topic_mix: { w: Object.fromEntries(ids.map((id) => [id, id === 'bank' ? 4 : 0])), p: 0 } })
    const first = s.batch().words.findIndex((w) => topicOfWord(w) === 'bank')
    expect(first).toBeGreaterThanOrEqual(0)
    const target = s.batch().words[first]
    s.reach(first)
    s.hide(first)
    expect(s.order.some((e) => e.startsWith('star:'))).toBe(false)
    expect(s.order).toContain(`hide:${target.esWord}:true`)
    s.undo()
    expect(s.order.some((e) => e.startsWith('star:'))).toBe(false)
    expect(s.order).toContain(`hide:${target.esWord}:false`)
  })

  it('a second batch the same day draws other topics than the first', () => {
    const s = sitting()
    const firstTopics = s.batch().words.map((w) => topicOfWord(w) ?? topicOfPhrase(w.esWord))
    for (let i = 0; i < 10; i++) s.reach(i)
    const next = selectLearnBatch(s.words(), s.settings(), NOW, topics)
    // the daily goal of 10 is spent: nothing left today, an empty batch
    expect(next.words).toHaveLength(0)
    const s2 = sitting({ daily_new_word_limit: 20 })
    const a = s2.batch().words.map((w) => topicOfWord(w) ?? topicOfPhrase(w.esWord)).join(',')
    for (let i = 0; i < 10; i++) s2.reach(i)
    const b = selectLearnBatch(s2.words(), s2.settings(), NOW, topics).words.map((w) => topicOfWord(w) ?? topicOfPhrase(w.esWord)).join(',')
    expect(a).not.toBe(b)
    expect(firstTopics.length).toBe(10)
  })
})

describe('the order of a batch: the first card is a word, and two phrases never meet', () => {
  const w = (name: string) => makeWord(name)
  const order = (names: string[]) => {
    const pick = spreadPhrases({ words: names.map(w), strata: names.map((_, i) => i) } as never)
    return { words: pick.words.map((x) => x.esWord), strata: pick.strata }
  }

  it('a batch with no phrase in it is left exactly as it was', () => {
    expect(order(['uno', 'dos', 'tres']).words).toEqual(['uno', 'dos', 'tres'])
  })

  it('a phrase that came first is met a card later, and the rest keep their order', () => {
    expect(order(['a lo mejor', 'uno', 'dos', 'tres']).words).toEqual(['uno', 'a lo mejor', 'dos', 'tres'])
  })

  it('two phrases in a row are parted by the next word, and the strata follow the cards', () => {
    const out = order(['uno', 'ni en pedo', 'sacar turno', 'dos'])
    expect(out.words).toEqual(['uno', 'ni en pedo', 'dos', 'sacar turno'])
    expect(out.strata).toEqual([0, 1, 3, 2])
  })

  it('when only phrases are left they cannot be parted, and nothing is lost', () => {
    const out = order(['a lo mejor', 'ni en pedo', 'sacar turno'])
    expect(out.words).toHaveLength(3)
    expect([...out.words].sort()).toEqual(['a lo mejor', 'ni en pedo', 'sacar turno'])
  })

  it('every batch the topics draw, over many days and mixes, starts with a word and has no two phrases in a row (goal 7, phrases on «Поровну», four topics at the top)', () => {
    const mix = (phrase: number) => ({ positions: Object.fromEntries(ids.slice(0, 4).map((id) => [id, 4])), phrase })
    let phrasesSeen = 0
    for (const phrase of [0, 1, 2]) {
      for (let d = 0; d < 120; d++) {
        const day = new Date(2026, 11, 10 + d, 12, 0)
        const settings = parseSettings({ daily_new_word_limit: 7, [TOPIC_MIX_KEY]: topicMixPatch(mix(phrase))[TOPIC_MIX_KEY] })
        const words = selectLearnBatch(dictionary, settings, day, topics).words
        const kinds = words.map((x) => isPhrase(x.esWord))
        expect(kinds[0], `day ${d}, phrase step ${phrase}: ${words.map((x) => x.esWord).join(' | ')}`).toBe(false)
        for (let i = 1; i < kinds.length; i++) expect(kinds[i] && kinds[i - 1], `day ${d}, phrase step ${phrase}`).toBe(false)
        phrasesSeen += kinds.filter(Boolean).length
      }
    }
    expect(phrasesSeen).toBeGreaterThan(100) // the test is not passing for want of phrases
  })
})

describe('what the mixer says the settings mean in practice', () => {
  it('the topics\' places in a day: half of each batch of ten, rounded down, and the phrases a range of that', () => {
    const plan = (goal: number, phrase: number) => { const p = lanePlan(goal, phrase); return [p.slots, p.phraseLow, p.phraseHigh] }
    expect([0, 1, 2, 3, 5, 7, 10, 12, 15, 20].map((g) => lanePlan(g, 1).slots)).toEqual([0, 0, 1, 1, 2, 3, 5, 6, 7, 10])
    expect(plan(5, 0)).toEqual([2, 0, 0])
    expect(plan(5, 1)).toEqual([2, 0, 1])
    expect(plan(5, 2)).toEqual([2, 1, 1])
    expect(plan(7, 2)).toEqual([3, 1, 2])
    expect(plan(7, 1)).toEqual([3, 0, 1])
    expect(plan(10, 1)).toEqual([5, 1, 2])
    expect(plan(10, 2)).toEqual([5, 2, 3])
    expect(plan(20, 1)).toEqual([10, 2, 4])
    expect(plan(20, 2)).toEqual([10, 4, 6])
  })

  it('agrees with what Learn really draws: the batch holds the planned number of topic items, and the phrases fall inside the planned range', () => {
    for (const [goal, phrase] of [[5, 2], [7, 2], [7, 1], [10, 2], [10, 1]] as const) {
      const plan = lanePlan(goal, phrase)
      let min = Infinity
      let max = 0
      for (let d = 0; d < 80; d++) {
        const day = new Date(2026, 11, 10 + d, 12, 0)
        const settings = parseSettings({ daily_new_word_limit: goal, [TOPIC_MIX_KEY]: topicMixPatch({ positions: {}, phrase })[TOPIC_MIX_KEY] })
        const batch = selectLearnBatch(dictionary, settings, day, topics)
        const fromTopics = batch.words.filter((w) => topicOfWord(w) !== null || topicOfPhrase(w.esWord) !== null).length
        expect(fromTopics, `goal ${goal}, day ${d}`).toBeGreaterThanOrEqual(plan.slots)
        const phrases = batch.drafts.size
        min = Math.min(min, phrases)
        max = Math.max(max, phrases)
      }
      expect(min, `goal ${goal} phrase ${phrase}`).toBeGreaterThanOrEqual(plan.phraseLow)
      expect(max, `goal ${goal} phrase ${phrase}`).toBeLessThanOrEqual(plan.phraseHigh)
    }
  })

  it('names the case: no goal, a goal too small for a place, all topics off, and otherwise the plan with how the topics are weighted', () => {
    expect(mixEffect(0, USUAL_MIX, topics, 0)).toEqual({ kind: 'noGoal' })
    expect(mixEffect(1, USUAL_MIX, topics, 0)).toEqual({ kind: 'tooSmall', goal: 1 })
    expect(mixEffect(7, mixOf(Object.fromEntries(ids.map((id) => [id, 0]))), topics, 0)).toEqual({ kind: 'allOff' })
    expect(mixEffect(7, USUAL_MIX, topics, 0)).toMatchObject({ kind: 'plan', goal: 7, total: 3, emphasis: 'even', queued: false })
    expect(mixEffect(7, mixOf({ [ids[0]]: 3 }), topics, 0)).toMatchObject({ emphasis: 'custom' })
    expect(mixEffect(7, mixOf({ [ids[0]]: 4 }), topics, 2)).toMatchObject({ emphasis: 'important', queued: true })
    expect(mixEffect(7, mixOf({ [ids[0]]: 4 }, 2), topics, 0)).toMatchObject({ phraseStep: 2, phraseLow: 1, phraseHigh: 2 })
  })
})

describe('the progress the Home row shows', () => {
  const words = dictionary
  it('with topics at Important: out of those topics only, with their own total', () => {
    const one = topicProgress(topics, mixOf({ [ids[0]]: 4 }), words, NOW)
    const both = topicProgress(topics, mixOf({ [ids[0]]: 4, [ids[1]]: 4 }), words, NOW)
    expect(one.total).toBeGreaterThan(0)
    expect(both.total!).toBeGreaterThan(one.total!)
    expect(one.total!).toBeLessThan(topics.reduce((n, t) => n + t.words.length + t.phrases.length, 0))
  })

  it('without any: what has been learned from the topics that are on, and no total at all', () => {
    expect(topicProgress(topics, USUAL_MIX, words, NOW).total).toBeNull()
    expect(topicProgress(topics, mixOf({ [ids[0]]: 3, [ids[1]]: 0 }), words, NOW).total).toBeNull()
  })

  it('counts learned words of the Important topics, and of the topics that are on when none is Important', () => {
    const topic = topics[0]
    const key = topic.words.find((k) => wordOf(indexWords(dictionary), k))!
    const learnedOne = dictionary.map((x) => (wordKey(x.esWord) === wordKey(key) ? { ...x, repetitions: 5, interval: 30 } : x))
    expect(topicProgress(topics, mixOf({ [topic.id]: 4 }), learnedOne, NOW).learned).toBe(topicProgress(topics, mixOf({ [topic.id]: 4 }), dictionary, NOW).learned + 1)
    expect(topicProgress(topics, USUAL_MIX, learnedOne, NOW).learned).toBe(topicProgress(topics, USUAL_MIX, dictionary, NOW).learned + 1)
    // a topic that is off is not counted, with or without a total
    expect(topicProgress(topics, mixOf({ [topic.id]: 0 }), learnedOne, NOW).learned).toBe(topicProgress(topics, mixOf({ [topic.id]: 0 }), dictionary, NOW).learned)
  })
})

describe('the Debug preview', () => {
  it('shows what Learn would hand out with the topics: the same words in the same order, the drawn ones named "topic mixer"; without topics there are none', () => {
    const settings = parseSettings({ daily_new_word_limit: 10 })
    const batch = selectLearnBatch(dictionary, settings, NOW, topics)
    const preview = previewLearnBatch(dictionary, settings, NOW, topics)
    expect(preview.entries.map((e) => e.esWord)).toEqual(batch.words.map((w) => w.esWord))
    const drawn = preview.entries.filter((e) => e.source === 'topic')
    expect(drawn).toHaveLength(topicSlots(10))
    expect(previewLine(drawn[0])).toContain('topic mixer')
    expect(previewLearnBatch(dictionary, settings, NOW).entries.some((e) => e.source === 'topic')).toBe(false)
  })
})

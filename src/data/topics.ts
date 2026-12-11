import { addCustomWord, blankValues, type CustomWordDeps, type WordValues } from './customWords'
import { CUSTOM_REGISTERS, customRegister, customRegion } from './customMarks'
import { MAX_PHRASE_WORDS, isPhrase, isPhrasePos, phraseKey, type PhrasePos } from './phrases'
import { LEARN_BATCH_SIZE } from './learn'
import { canStar, starredSlots } from './starred'
import type { Word } from './types'
import { wordStatus } from './wordState'
import { wordKey } from './words'
import type { RioRegion } from './rio'
import type { WriteQueue } from './writeQueue'

// Topic sets: words and phrases by life situation (the supermarket, the doctor, the bank), behind the topic_sets feature flag. The content is public/topics.json, built by tools/topics: for each
// topic an ordered list of dictionary keys (the most useful in that situation first) and its phrases. A topic holds no state of its own. A word in it is added by setting its star ("learn sooner":
// Learn teaches starred words first, at the person's own pace); a phrase is added as one of their own words (the same call as typing a phrase in) and starred. What a word or phrase is,
// "new", "in the queue", "learning" or "learned", is read off the person's words, so nothing here can fall out of step with Learn or Review.

/** The icons the topics use (drawn by the topics screens). */
export const TOPIC_ICONS = ['cart', 'cup', 'cross', 'bus', 'house', 'bank', 'chat', 'hand', 'briefcase', 'sun', 'dumbbell'] as const
export type TopicIcon = (typeof TOPIC_ICONS)[number]

export interface TopicPhrase {
  es: string
  pos: PhrasePos
  ru: string
  en: string
  example: string
  exampleRu: string
  exampleEn: string
  /** The phrase as it stands in the example (the marks around it left out); null when it does not. */
  form: string | null
  region: RioRegion | null
  register: (typeof CUSTOM_REGISTERS)[number] | null
}

export interface Topic {
  id: string
  icon: TopicIcon
  ru: string
  en: string
  /** Dictionary keys (es_word), the most useful in this situation first. */
  words: readonly string[]
  phrases: readonly TopicPhrase[]
}

const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''

function parsePhrase(raw: unknown): TopicPhrase | null {
  if (raw === null || typeof raw !== 'object') return null
  const p = raw as Record<string, unknown>
  if (!text(p.es) || !isPhrase(p.es) || p.es.trim().split(/\s+/).length > MAX_PHRASE_WORDS) return null
  if (!isPhrasePos(typeof p.pos === 'string' ? p.pos : null)) return null
  if (!text(p.ru) || !text(p.en) || !text(p.example) || !text(p.exampleRu) || !text(p.exampleEn)) return null
  return {
    es: p.es.trim(),
    pos: p.pos as PhrasePos,
    ru: p.ru,
    en: p.en,
    example: p.example,
    exampleRu: p.exampleRu,
    exampleEn: p.exampleEn,
    form: text(p.form) && p.example.includes(p.form) ? p.form : null,
    region: customRegion(p.region),
    register: customRegister(p.register),
  }
}

/** The topics from the file's JSON. Anything that does not fit is left out (an unknown version is no topics at all), so a bad file shows less and never breaks the app. */
export function parseTopics(raw: unknown): Topic[] {
  if (raw === null || typeof raw !== 'object' || (raw as { v?: unknown }).v !== 1) return []
  const list = (raw as { topics?: unknown }).topics
  if (!Array.isArray(list)) return []
  const topics: Topic[] = []
  for (const item of list) {
    if (item === null || typeof item !== 'object') continue
    const t = item as Record<string, unknown>
    if (!text(t.id) || !text(t.ru) || !text(t.en) || !Array.isArray(t.words) || !Array.isArray(t.phrases)) continue
    const icon = (TOPIC_ICONS as readonly string[]).includes(t.icon as string) ? (t.icon as TopicIcon) : 'cart'
    const words = t.words.filter(text)
    const phrases = t.phrases.map(parsePhrase).filter((p): p is TopicPhrase => p !== null)
    if (words.length + phrases.length === 0) continue
    topics.push({ id: t.id, icon, ru: t.ru, en: t.en, words, phrases })
  }
  return topics
}

export const TOPICS_URL = '/topics.json'

/** Reads the topics file; null when it cannot be read (the topics are then simply not offered). */
export async function fetchTopics(fetcher: typeof fetch = fetch): Promise<Topic[] | null> {
  try {
    const res = await fetcher(TOPICS_URL)
    if (!res.ok) return null
    const topics = parseTopics(await res.json())
    return topics.length > 0 ? topics : null
  } catch {
    return null
  }
}

// ---- what each item is ----

/**
 * Where a word or phrase stands for this person:
 *   learned      well learned (the interval is three weeks or more), or marked as known
 *   learning     studied, not yet well learned
 *   queued       starred, waiting for Learn (a star is only ever set on a word Learn can still teach)
 *   new          not studied and not starred: it can be added
 *   unavailable  cannot be added or taught (not in the dictionary, or a part of speech Learn does not drill)
 */
export type ItemState = 'learned' | 'learning' | 'queued' | 'new' | 'unavailable'

export function itemState(word: Word | undefined, now: Date): ItemState {
  if (!word) return 'unavailable'
  const status = wordStatus(word, now)
  if (status.kind === 'hidden' || status.kind === 'wellLearned') return 'learned'
  if (status.kind === 'learning') return 'learning'
  if (status.kind === 'new') return word.isFavorite && canStar(word) ? 'queued' : canStar(word) ? 'new' : 'unavailable'
  return 'unavailable'
}

/** The person's words by key, and their own phrases by phrase key (the text without the marks around it, lower-cased): how a topic's items are found. */
export interface WordIndex {
  byKey: ReadonlyMap<string, Word>
  phrases: ReadonlyMap<string, Word>
}

export function indexWords(words: readonly Word[]): WordIndex {
  const byKey = new Map<string, Word>()
  const phrases = new Map<string, Word>()
  for (const w of words) {
    byKey.set(wordKey(w.esWord), w)
    if (isPhrase(w.esWord)) phrases.set(phraseKey(w.esWord), w)
  }
  return { byKey, phrases }
}

export const wordOf = (index: WordIndex, key: string): Word | undefined => index.byKey.get(wordKey(key))
/** The phrase as one of this person's own words, when it is there (they added it, or typed it in themselves). */
export const phraseWordOf = (index: WordIndex, phrase: TopicPhrase): Word | undefined => index.phrases.get(phraseKey(phrase.es))

/** A phrase that is not among their words yet is new; one that is is whatever that word is. */
export function phraseState(index: WordIndex, phrase: TopicPhrase, now: Date): ItemState {
  const word = phraseWordOf(index, phrase)
  return word ? itemState(word, now) : 'new'
}

export interface Tally {
  learned: number
  learning: number
  queued: number
  new: number
  total: number
}

const tally = (states: readonly ItemState[]): Tally => {
  const t: Tally = { learned: 0, learning: 0, queued: 0, new: 0, total: 0 }
  for (const s of states) {
    if (s === 'unavailable') continue
    t[s]++
    t.total++
  }
  return t
}

export interface TopicTally {
  words: Tally
  phrases: Tally
}

export function topicTally(topic: Topic, index: WordIndex, now: Date): TopicTally {
  return {
    words: tally(topic.words.map((key) => itemState(wordOf(index, key), now))),
    phrases: tally(topic.phrases.map((p) => phraseState(index, p, now))),
  }
}

/** The part of the topic that is learned, 0 to 1, over its words and phrases together. */
export function learnedShare(t: TopicTally): number {
  const total = t.words.total + t.phrases.total
  return total === 0 ? 0 : (t.words.learned + t.phrases.learned) / total
}

// ---- adding ----

/** The values a phrase is saved with: as typed into the form, with its example and the form it stands in. */
export function valuesOfPhrase(phrase: TopicPhrase): WordValues {
  return {
    ...blankValues(),
    esWord: phrase.es,
    pos: phrase.pos,
    enTranslation: phrase.en,
    ruTranslation: phrase.ru,
    exampleSentence: phrase.example,
    exampleTranslationEn: phrase.exampleEn,
    exampleTranslationRu: phrase.exampleRu,
    wordFormInExample: phrase.form,
    region: phrase.region,
    register: phrase.register,
  }
}

export interface StarDeps {
  applyFavorite: (esWords: readonly string[], favorite: boolean) => void
  queue: Pick<WriteQueue, 'enqueueFavorite'>
}

/** The words of a topic that can be added now: not studied, not hidden, not starred, something Learn can teach. */
export function addableWords(topic: Topic, index: WordIndex, now: Date): Word[] {
  const out: Word[] = []
  for (const key of topic.words) {
    const word = wordOf(index, key)
    if (word && itemState(word, now) === 'new') out.push(word)
  }
  return out
}

/** Adds the words: each gets its star. Returns how many. */
export function addWords(words: readonly Word[], deps: StarDeps): number {
  if (words.length === 0) return 0
  deps.applyFavorite(words.map((w) => w.esWord), true)
  for (const w of words) deps.queue.enqueueFavorite(w.esWord, true)
  return words.length
}

/**
 * Adds a phrase: as one of the person's own words (saved and starred), or, when they already have it (a phrase they typed in themselves, or one they deleted the star of), by starring that word.
 * Returns whether anything was added.
 */
export function addPhrase(phrase: TopicPhrase, index: WordIndex, deps: CustomWordDeps): boolean {
  const have = phraseWordOf(index, phrase)
  if (have) return addWords(canStar(have) && !have.isFavorite ? [have] : [], deps) > 0
  const result = addCustomWord(valuesOfPhrase(phrase), deps)
  if (result.status === 'added') return true
  // a duplicate the index does not know (the phrase is another card's name: an alias, a Rioplatense form): that card is what the person gets
  if (result.status === 'duplicate' && canStar(result.duplicate.word) && !result.duplicate.word.isFavorite) return addWords([result.duplicate.word], deps) > 0
  return false
}

/** The phrases of a topic that can be added now. */
export function addablePhrases(topic: Topic, index: WordIndex, now: Date): TopicPhrase[] {
  return topic.phrases.filter((p) => phraseState(index, p, now) === 'new')
}

// ---- how long it takes ----

/** How many starred words Learn teaches in a day at this daily goal: 70% of each batch of ten (starredSlots), the last, shorter batch included. */
export function starredPerDay(dailyLimit: number): number {
  if (dailyLimit <= 0) return 0
  const full = Math.floor(dailyLimit / LEARN_BATCH_SIZE)
  return full * starredSlots(LEARN_BATCH_SIZE) + starredSlots(dailyLimit % LEARN_BATCH_SIZE)
}

/**
 * How many days it takes to teach `waiting` starred words (the ones already waiting and the ones being added) at this daily goal, or null when the goal is off (Learn gives nothing
 * new then, so no time can be named).
 */
export function daysToTeach(waiting: number, dailyLimit: number): number | null {
  const perDay = starredPerDay(dailyLimit)
  return perDay === 0 ? null : Math.ceil(waiting / perDay)
}

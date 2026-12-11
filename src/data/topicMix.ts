import { rowFromValues } from './customWords'
import { phraseKey } from './phrases'
import { indexWords, itemState, phraseState, phraseWordOf, valuesOfPhrase, wordOf, type Topic, type TopicPhrase } from './topics'
import type { SettingsPatch, UserSettings, Word } from './types'
import { hashString } from './wordOfDay'
import { customWordFromRow, wordKey } from './words'

// The topic mixer: what the person wants to learn first. Each topic has a position on five steps (off, less often, usual, more often, priority) and the phrases have a share of their own
// (none, some, half). They set what the TOPIC LANE of a Learn batch holds: half of it (see TOPIC_LANE_SHARE) comes from the topics, chosen by weight, phrases and words in the share asked,
// and the rest stays the frequency order. Nothing is stored but the positions that are not the usual one, so a topic added to the file later starts in the middle, and the weights
// can be tuned without rewriting anyone's data. Behind the topic_sets flag: without it nothing here is read.

/** The key in the settings blob: `{ w?: { [topicId]: 0 | 1 | 3 | 4 }, p?: 0 | 2 }`. Absent, or any part of it absent, is the usual. */
export const TOPIC_MIX_KEY = 'topic_mix'

/** The five positions of a topic, off to priority, and the weight each gives it in the draw. The middle one (2) is the usual. */
export const MIX_STEPS = 5
export const MIX_USUAL = 2
export const MIX_WEIGHTS: readonly number[] = [0, 0.5, 1, 1.5, 2]

/** The three positions of the phrase share, and the share of the topic lane each gives to phrases. The middle one (1) is the usual. */
export const PHRASE_STEPS = 3
export const PHRASE_USUAL = 1
export const PHRASE_SHARES: readonly number[] = [0, 0.25, 0.5]

/** The part of a Learn batch the topics fill (half). The rest is the frequency order, as before; stars still lead first, within their own cap. */
export const TOPIC_LANE_SHARE = 0.5

export interface TopicMix {
  /** Topic id -> position 0..4, for the topics that are not in the middle. */
  readonly positions: Readonly<Record<string, number>>
  /** The phrase share's position 0..2. */
  readonly phrase: number
}

export const USUAL_MIX: TopicMix = { positions: {}, phrase: PHRASE_USUAL }

const isStep = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max

/** The mix in the blob's value; anything that does not fit is the usual (a bad value never breaks Learn). */
export function parseTopicMix(value: unknown): TopicMix {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return USUAL_MIX
  const v = value as { w?: unknown; p?: unknown }
  const positions: Record<string, number> = {}
  if (v.w !== null && typeof v.w === 'object' && !Array.isArray(v.w)) {
    for (const [id, pos] of Object.entries(v.w as Record<string, unknown>)) if (isStep(pos, MIX_STEPS - 1) && pos !== MIX_USUAL) positions[id] = pos
  }
  return { positions, phrase: isStep(v.p, PHRASE_STEPS - 1) ? v.p : PHRASE_USUAL }
}

export const positionOf = (mix: TopicMix, topicId: string): number => mix.positions[topicId] ?? MIX_USUAL
export const weightOf = (mix: TopicMix, topicId: string): number => MIX_WEIGHTS[positionOf(mix, topicId)]
/** Whether two mixes are the same choice (a step the same as the usual one is not stored, so the stored positions are compared as they are). */
export function sameMix(a: TopicMix, b: TopicMix): boolean {
  const ids = new Set([...Object.keys(a.positions), ...Object.keys(b.positions)])
  for (const id of ids) if (positionOf(a, id) !== positionOf(b, id)) return false
  return a.phrase === b.phrase
}
export const isUsualMix = (mix: TopicMix): boolean => Object.keys(mix.positions).length === 0 && mix.phrase === PHRASE_USUAL

/** The mix with one topic moved (to the middle it leaves no trace). */
export function withPosition(mix: TopicMix, topicId: string, position: number): TopicMix {
  const positions = { ...mix.positions }
  if (position === MIX_USUAL) delete positions[topicId]
  else positions[topicId] = position
  return { ...mix, positions }
}

export const withPhrase = (mix: TopicMix, phrase: number): TopicMix => ({ ...mix, phrase })

/** The settings patch that stores a mix: the usual one is stored as an empty object (it says "this person has seen the mixer"), never as an absent key. */
export function topicMixPatch(mix: TopicMix): SettingsPatch {
  const value: { w?: Record<string, number>; p?: number } = {}
  if (Object.keys(mix.positions).length > 0) value.w = { ...mix.positions }
  if (mix.phrase !== PHRASE_USUAL) value.p = mix.phrase
  return { [TOPIC_MIX_KEY]: value }
}

/** The topics that are not off, and what is left of the person's attention: for the Home row. */
export const activeTopics = (topics: readonly Topic[], mix: TopicMix): Topic[] => topics.filter((t) => weightOf(mix, t.id) > 0)

/** The topics set to priority (the ones the Home row names). */
export const priorityTopics = (topics: readonly Topic[], mix: TopicMix): Topic[] => topics.filter((t) => positionOf(mix, t.id) === MIX_STEPS - 1)

// ---- the draw ----

/** How many of a batch's slots the topics may fill: half of it, rounded down. */
export const topicSlots = (size: number): number => (size <= 0 ? 0 : Math.floor(size * TOPIC_LANE_SHARE))

/** A number in [0, 1) from a seed, the same on every run and device. */
const unit = (seed: string): number => hashString(seed) / 0x1_0000_0000

/** `x` rounded up with the chance of its fraction, decided by the seed: 1.25 is 1 on most days and 2 on some, so over days the share comes out right. */
function roundBySeed(x: number, seed: string): number {
  const whole = Math.floor(x)
  return whole + (unit(seed) < x - whole ? 1 : 0)
}

export interface TopicPicks {
  /** The words and phrases to lead the topic lane, in the order they are shown. A phrase the person does not have yet is a draft (see `drafts`). */
  readonly items: readonly Word[]
  /** The phrases among `items` that are not the person's own words yet, by word key: they are saved when their card is first reached, not before. */
  readonly drafts: ReadonlyMap<string, TopicPhrase>
}

export const NO_PICKS: TopicPicks = { items: [], drafts: new Map() }

interface Candidates {
  words: Word[]
  phrases: { phrase: TopicPhrase; word: Word }[]
}

/** What the topics hold for this person, worked out once from their words (the costly part of a draw): per topic, the words and phrases they have not met, in the topic's own order. */
export interface TopicPool {
  readonly topics: readonly Topic[]
  /** The phrases that are not their own words yet and can be: a phrase whose text is another card's name (an alias, a Rioplatense form) is left out, saving it would be refused. */
  readonly byTopic: ReadonlyMap<string, Candidates>
  readonly ownKeys: ReadonlySet<string>
}

/** The names, among `wanted`, that some word of the person already goes by (its own word, Rioplatense form or alias): one pass over the words, where findDuplicate would make one per phrase. */
function namesInUse(words: readonly Word[], wanted: ReadonlySet<string>): Set<string> {
  const out = new Set<string>()
  const add = (text: string | null | undefined) => {
    if (!text) return
    const key = phraseKey(text)
    if (wanted.has(key)) out.add(key)
  }
  for (const w of words) {
    add(w.esWord)
    add(w.esRioplatense)
    if (w.rio) {
      add(w.rio.form)
      add(w.rio.altForm)
    }
    for (const alias of w.aliases) add(alias)
  }
  return out
}

export function prepareTopicPool(topics: readonly Topic[], words: readonly Word[], now: Date): TopicPool {
  const index = indexWords(words)
  const wanted = new Set(topics.flatMap((t) => t.phrases.map((p) => phraseKey(p.es))))
  const inUse = namesInUse(words, wanted)
  const byTopic = new Map<string, Candidates>()
  for (const topic of topics) {
    const out: Candidates = { words: [], phrases: [] }
    for (const key of topic.words) {
      const word = wordOf(index, key)
      if (word && itemState(word, now) === 'new') out.words.push(word)
    }
    for (const phrase of topic.phrases) {
      const own = phraseWordOf(index, phrase)
      if (own) {
        if (itemState(own, now) === 'new') out.phrases.push({ phrase, word: own })
        continue
      }
      if (inUse.has(phraseKey(phrase.es))) continue
      out.phrases.push({ phrase, word: customWordFromRow(rowFromValues(valuesOfPhrase(phrase))) })
    }
    byTopic.set(topic.id, out)
  }
  return { topics, byTopic, ownKeys: new Set(index.byKey.keys()) }
}

/**
 * The topic lane of a batch: up to `slots` words and phrases from the topics, by the mix. The phrases are a share of the slots (the phrase step), the rest words; each slot picks a
 * topic by weight (a seeded draw, so the same day gives the same batch) and takes that topic's next item of the kind. A topic with nothing left of a kind is passed over; when no
 * topic has any of the kind the slot goes to the other kind, and when there is nothing of either it is left empty (the batch's frequency picks fill it). A topic that is off is never
 * drawn, and an item that two topics share is drawn once.
 */
export function drawTopicItems(pool: TopicPool, mix: TopicMix, slots: number, seed: string): TopicPicks {
  if (slots <= 0 || pool.topics.length === 0) return NO_PICKS
  const share = PHRASE_SHARES[mix.phrase] ?? PHRASE_SHARES[PHRASE_USUAL]
  const used = new Set<string>()
  const at = new Map<string, number>() // topic id + kind -> how far it has been taken
  const items: { word: Word; phrase: TopicPhrase | null }[] = []

  const peek = (topic: Topic, kind: 'words' | 'phrases'): { word: Word; phrase: TopicPhrase | null } | null => {
    const list = pool.byTopic.get(topic.id)?.[kind] ?? []
    const slot = `${topic.id}|${kind}`
    let i = at.get(slot) ?? 0
    while (i < list.length) {
      const entry = list[i]
      const word = 'word' in entry ? entry.word : entry
      if (!used.has(wordKey(word.esWord))) break
      i++
    }
    at.set(slot, i)
    if (i >= list.length) return null
    const entry = list[i]
    return 'word' in entry ? { word: entry.word, phrase: entry.phrase } : { word: entry, phrase: null }
  }

  const draw = (kind: 'words' | 'phrases', count: number): number => {
    let drawn = 0
    for (let i = 0; i < count; i++) {
      const open = pool.topics.filter((t) => weightOf(mix, t.id) > 0 && peek(t, kind) !== null)
      if (open.length === 0) break
      const total = open.reduce((sum, t) => sum + weightOf(mix, t.id), 0)
      let left = unit(`${seed}|${kind}|${i}`) * total
      let chosen = open[open.length - 1]
      for (const t of open) {
        left -= weightOf(mix, t.id)
        if (left < 0) {
          chosen = t
          break
        }
      }
      const next = peek(chosen, kind)!
      used.add(wordKey(next.word.esWord))
      items.push(next)
      drawn++
    }
    return drawn
  }

  // phrases first, then words; what one kind could not give goes to the other
  const wantPhrases = Math.min(slots, roundBySeed(slots * share, `${seed}|phrases`))
  const gotPhrases = draw('phrases', wantPhrases)
  const gotWords = draw('words', slots - gotPhrases)
  if (gotPhrases + gotWords < slots) draw('phrases', slots - gotPhrases - gotWords)

  // a stable shuffle, so the phrases are not all last
  items.sort((a, b) => hashString(`${seed}|order|${a.word.esWord.toLowerCase()}`) - hashString(`${seed}|order|${b.word.esWord.toLowerCase()}`))
  const drafts = new Map<string, TopicPhrase>()
  for (const item of items) if (item.phrase && !pool.ownKeys.has(wordKey(item.word.esWord))) drafts.set(wordKey(item.word.esWord), item.phrase)
  return { items: items.map((i) => i.word), drafts }
}

export interface PickDeps {
  topics: readonly Topic[]
  mix: TopicMix
  words: readonly Word[]
  /** Fills at most this many slots. */
  slots: number
  /** The seed of the day (the local date, and what has been learned today, so a second batch draws other topics than the first). */
  seed: string
  now: Date
}

/** The two steps in one: what Learn does for a batch. */
export function pickTopicItems(deps: PickDeps): TopicPicks {
  if (deps.slots <= 0 || deps.topics.length === 0) return NO_PICKS
  return drawTopicItems(prepareTopicPool(deps.topics, deps.words, deps.now), deps.mix, deps.slots, deps.seed)
}

/**
 * How far the person has come, as the Home row says it. With topics marked Important (the top step), out of THOSE topics only (`total` is what is in them: a figure that means something
 * to the person who chose them); without, the items learned from the topics that are not off, and no total (`total` is null: all of the topics together is a number nobody is working
 * towards). Learned is well learned or marked as known; an item two topics share is counted once, and the ones that cannot be taught are left out.
 */
export function topicProgress(topics: readonly Topic[], mix: TopicMix, words: readonly Word[], now: Date): { learned: number; total: number | null } {
  const important = priorityTopics(topics, mix)
  const counted = countItems(important.length > 0 ? important : activeTopics(topics, mix), words, now)
  return { learned: counted.learned, total: important.length > 0 ? counted.total : null }
}

function countItems(topics: readonly Topic[], words: readonly Word[], now: Date): { learned: number; total: number } {
  const index = indexWords(words)
  const seen = new Set<string>()
  let learned = 0
  let total = 0
  const count = (key: string, state: ReturnType<typeof itemState>) => {
    if (state === 'unavailable' || seen.has(key)) return
    seen.add(key)
    total++
    if (state === 'learned') learned++
  }
  for (const topic of topics) {
    for (const key of topic.words) count(wordKey(key), itemState(wordOf(index, key), now))
    for (const phrase of topic.phrases) count(`phrase|${phraseKey(phrase.es)}`, phraseState(index, phrase, now))
  }
  return { learned, total }
}

/** What a day's goal gives the topics: how many of the day's new words come from them, and how many of those are phrases (a range: each batch rounds its share up or down by the day's seed). */
export interface LanePlan {
  /** The new words a day asks for. */
  readonly goal: number
  /** The places the topics have in a day: half of each batch, rounded down (a goal over a batch is several batches). */
  readonly slots: number
  readonly phraseLow: number
  readonly phraseHigh: number
}

export function lanePlan(goal: number, phraseStep: number, batch: number = 10): LanePlan {
  const share = PHRASE_SHARES[phraseStep] ?? PHRASE_SHARES[PHRASE_USUAL]
  let left = Math.max(0, Math.floor(goal))
  let slots = 0
  let low = 0
  let high = 0
  while (left > 0) {
    const size = Math.min(batch, left)
    left -= size
    const here = topicSlots(size)
    slots += here
    low += Math.floor(here * share)
    high += Math.ceil(here * share)
  }
  return { goal: Math.max(0, Math.floor(goal)), slots, phraseLow: low, phraseHigh: high }
}

/** What the mixer says the settings mean in practice: worked out from the daily goal and the (draft) mix. */
export type MixEffect =
  | { kind: 'noGoal' }
  | { kind: 'tooSmall'; goal: number }
  | { kind: 'allOff' }
  | {
      kind: 'plan'
      goal: number
      /** From the topics, a day. */
      total: number
      phraseStep: number
      phraseLow: number
      phraseHigh: number
      /** What is said about the topics themselves: one at the top (twice as likely as the usual), some moved, or all as usual. */
      emphasis: 'important' | 'custom' | 'even'
      /** Words wait in the learning queue: they come first and take some of the places. */
      queued: boolean
    }

export function mixEffect(goal: number, mix: TopicMix, topics: readonly Topic[], queuedWords: number): MixEffect {
  if (!(goal >= 1)) return { kind: 'noGoal' }
  const plan = lanePlan(goal, mix.phrase)
  if (plan.slots === 0) return { kind: 'tooSmall', goal: plan.goal }
  if (activeTopics(topics, mix).length === 0) return { kind: 'allOff' }
  const emphasis = priorityTopics(topics, mix).length > 0 ? 'important' : Object.keys(mix.positions).length > 0 ? 'custom' : 'even'
  return { kind: 'plan', goal: plan.goal, total: plan.slots, phraseStep: mix.phrase, phraseLow: plan.phraseLow, phraseHigh: plan.phraseHigh, emphasis, queued: queuedWords > 0 }
}

/** The settings' part of this: the stored mix of an account. */
export const mixOf = (settings: Pick<UserSettings, 'topicMix'>): TopicMix => settings.topicMix

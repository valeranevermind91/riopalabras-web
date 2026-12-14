import { headword } from './headword'
import { shuffled } from '../lib/random'
import { searchWords, type MatchVia } from './search'
import type { Word } from './types'
import { dueDate, lastReviewedAt, wordStatus, type WordStatus } from './wordState'
import { canStar } from './starred'
import { compareByRank } from './words'

/** The three lists: every word, the words started (studied at least once), and the words marked as known (hidden). */
export type Segment = 'all' | 'started' | 'hidden'
/** How the list is ordered (a search is always ordered by how well it matches instead). */
export type SortKey = 'frequency' | 'az' | 'due' | 'recent' | 'random'
/** The Progress filter: one stage at a time. Hidden words have no stage (they are in Known); reference-only words are a group of their own. */
export type StageFilter = 'new' | 'learning' | 'wellLearned' | 'reference'
export type PosFilter = 'verb' | 'noun' | 'adj' | 'adv'

export interface ListFilters {
  /** One stage at a time (tap again to clear). */
  stage: StageFilter | null
  /** Only the words whose next review has arrived. Overlaps the stages: a learning word that is due is under both. */
  due: boolean
  /** Only the words set to "learn sooner" that are still waiting (starred, and Learn can still teach them). */
  favourites: boolean
  /** Only the words the user added. */
  custom: boolean
  /** One part of speech at a time. */
  pos: PosFilter | null
}

/** Everything the Words screen remembers while a word's detail is open. */
export interface ListView {
  segment: Segment
  sort: SortKey
  /** The shuffle's seed: picked when Random is chosen (again), kept while the screen is in use, so the order never changes by itself. */
  seed: number
  filters: ListFilters
  query: string
  scrollTop: number
}

/** Holds the list's view between visits to a word's detail (a plain holder: reading and writing it never re-renders anything). */
export function createViewStore() {
  let view: ListView | null = null
  return {
    get: (): ListView | null => view,
    set: (next: ListView) => {
      view = next
    },
  }
}


export const NO_FILTERS: ListFilters = { stage: null, due: false, favourites: false, custom: false, pos: null }

/**
 * The first time the list opens: every word, the ones studied most recently first (and, for a person who has studied nothing, the same as most common first). The view is
 * only held while the app is open (nothing about it is saved), so this is how the list opens every time the app does.
 */
export function initialListView(): ListView {
  return { segment: 'all', sort: 'recent', seed: 0, filters: NO_FILTERS, query: '', scrollTop: 0 }
}

export interface ListRow {
  word: Word
  status: WordStatus
  /** How a search matched, when there is a query. */
  via: MatchVia | null
}

export interface BuiltList {
  rows: ListRow[]
  /** True when a query is overriding the segment and the sort. */
  searching: boolean
}

const POS_CODES: Record<PosFilter, readonly string[]> = {
  verb: ['v', 'verb'],
  noun: ['n', 'noun', 'adj, n'],
  // "adj, adv", "adj, n": one card that is both, so either filter finds it
  adj: ['adj', 'adjective', 'adj, adv', 'adj, n'],
  adv: ['adv', 'adverb', 'adj, adv'],
}

const matchesPos = (word: Word, pos: PosFilter) => POS_CODES[pos].includes(word.pos.toLowerCase())

const collator = new Intl.Collator('es', { sensitivity: 'base' })

/** Earlier first; a word with no time at all goes last; ties by frequency. */
function byTime(time: (w: Word) => number | null, newestFirst: boolean) {
  return (a: Word, b: Word) => {
    const ta = time(a)
    const tb = time(b)
    if (ta === null && tb === null) return compareByRank(a, b)
    if (ta === null) return 1
    if (tb === null) return -1
    return ta === tb ? compareByRank(a, b) : newestFirst ? tb - ta : ta - tb
  }
}

/**
 * Recently studied: the words studied (repetitions above 0) by when they were last learned or reviewed, newest first; then the studied ones that have no time to go by (the
 * schedule is gone); then the words never studied, in the frequency order. A word with repetitions 0 is never studied whatever schedule it carries (one taken back to new, one
 * an earlier version lapsed), as the stages say. The time itself is worked back from the schedule (lastReviewedAt): exact for a word reviewed, the start of the day for a word
 * just learned (the schedule only keeps the day).
 */
function studiedAt(word: Word): number | null {
  return word.repetitions > 0 ? (lastReviewedAt(word)?.getTime() ?? null) : null
}
const tier = (word: Word): number => (word.repetitions <= 0 ? 2 : studiedAt(word) === null ? 1 : 0)
const byStudiedTime = byTime(studiedAt, true)
function recentlyStudied(a: Word, b: Word): number {
  return tier(a) - tier(b) || byStudiedTime(a, b)
}

function comparatorFor(sort: SortKey): (a: Word, b: Word) => number {
  switch (sort) {
    case 'az':
      return (a, b) => collator.compare(headword(a).text, headword(b).text) || compareByRank(a, b)
    case 'due':
      return byTime((w) => dueDate(w)?.getTime() ?? null, false)
    case 'recent':
      return recentlyStudied
    default:
      return compareByRank
  }
}

/**
 * The rows for a view. Without a query: the segment's words in the chosen order, narrowed by the filters. With a query:
 * every word, whatever the segment, ranked by how well it matches (Spanish, Rioplatense form, English and Russian,
 * accent-insensitive, no cap) and narrowed by the same filters; the sort does not apply, the match quality does.
 */
export function buildWordList(
  words: readonly Word[],
  view: Pick<ListView, 'segment' | 'filters' | 'query'> & Partial<Pick<ListView, 'sort' | 'seed'>>,
  now: Date,
): BuiltList {
  const query = view.query.trim()
  const searching = query !== ''
  const segment = view.segment

  let rows: ListRow[]
  if (searching) {
    rows = searchWords(words, query, Number.POSITIVE_INFINITY, { translations: true }).map((hit) => ({ word: hit.word, status: wordStatus(hit.word, now), via: hit.via }))
  } else {
    const inSegment = (w: Word) => (segment === 'hidden' ? w.isHidden : segment === 'started' ? wordStatus(w, now).started : true)
    // Random shuffles ALL the words once for the seed (from the plain frequency order, so a seed always gives the same
    // order), and the segment and the filters only take words out of that order. A shuffle of the segment itself would
    // be a different shuffle each time the segment changed size; this way a word that leaves the list (brought back from
    // Hidden, un-starred under Favourites) never moves any of the others, and any list is a subsequence of the same order.
    const ordered =
      view.sort === 'random'
        ? shuffled([...words].sort(compareByRank), view.seed ?? 0).filter(inSegment)
        : words.filter(inSegment).sort(comparatorFor(view.sort ?? 'frequency'))
    rows = ordered.map((word) => ({ word, status: wordStatus(word, now), via: null }))
  }

  const { stage, due, favourites, custom, pos } = view.filters
  // In the hidden list every word is "hidden", so the stage and Due filters have nothing to say there (a search brings the other words back, and the filters with them).
  const progressShown = segment !== 'hidden' || searching
  if (stage && progressShown) rows = rows.filter((r) => r.status.kind === stage)
  if (due && progressShown) rows = rows.filter((r) => r.status.due)
  if (favourites) rows = rows.filter((r) => r.word.isFavorite && canStar(r.word))
  if (custom) rows = rows.filter((r) => r.word.isCustom)
  if (pos) rows = rows.filter((r) => matchesPos(r.word, pos))

  return { rows, searching }
}

/** How many filters are on (the stage and Due filters do not count in the hidden list, where they are not offered). */
export function activeFilterCount(filters: ListFilters, segment: Segment, searching = false): number {
  const progressShown = segment !== 'hidden' || searching
  return (filters.stage && progressShown ? 1 : 0) + (filters.due && progressShown ? 1 : 0) + (filters.favourites ? 1 : 0) + (filters.custom ? 1 : 0) + (filters.pos ? 1 : 0)
}

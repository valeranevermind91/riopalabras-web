import { applyReview, recalledAfterAgain, stillForgotten, RELEARN_MS, type Quality } from '../sm2/sm2'
import { recordCards } from './dayCards'
import type { ReviewLog } from './reviewLog'
import type { MetricsRecorder } from './metrics'
import { isReviewDue } from './stats'
import { wordKey } from './words'
import type { ProgressUpdate, SettingsPatch, UserSettings, Word } from './types'

/** Fisher–Yates. `random` is injectable so tests can pin the order. */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** A session takes at most this many words from the due list. (If 20 turns out wrong, change the number: there is no setting for it.) */
export const REVIEW_SESSION_SIZE = 20
/** A word is shown at most this many times in one session: once as itself (four ratings), then as a check after an Again (two answers: see requeueAgain). */
export const REVIEW_MAX_SHOWINGS = 3
/**
 * A session never holds more cards than this, re-queues included. It is a BACKSTOP: what keeps an Again from looping is that a word is shown at most
 * REVIEW_MAX_SHOWINGS times, which already caps a session of REVIEW_SESSION_SIZE words at this number. The ceiling is the second, independent limit,
 * on the session as a whole: it binds whatever the session's size, and it is what the progress counter's denominator can never pass. Nothing on screen
 * mentions it.
 */
export const REVIEW_SESSION_CEILING = REVIEW_SESSION_SIZE * REVIEW_MAX_SHOWINGS

/**
 * One session's worth of the words due: what Home offers as "today's portion" when more are due than a session holds (the whole pile is not what the person is asked to do at once),
 * and every due word otherwise. It is always taken again from what is due NOW, so after a session it is the next portion (or what is left, if that is less). The daily-reminder
 * job (riopalabras-proxy, reminders.js) names the same number in its message, from its own copy of REVIEW_SESSION_SIZE.
 */
export const reviewPortion = (due: number, size: number = REVIEW_SESSION_SIZE): number => Math.min(Math.max(due, 0), size)

/** The words that are due right now: what the Home tile counts, and what sessions are drawn from. */
export const dueWords = (words: readonly Word[], now: Date): Word[] => words.filter((w) => isReviewDue(w, now))

/**
 * How long past its next_review a word is, in milliseconds. A learned word with no stored next_review has no date to measure (it counts as due,
 * see isReviewDue), so it counts as just due: the words that have waited longest come first.
 */
export const overdueMs = (word: Word, now: Date): number => (word.nextReview === null ? 0 : now.getTime() - word.nextReview.getTime())

/**
 * The cards for one Review session: the REVIEW_SESSION_SIZE words that are most overdue, then shuffled. The cap decides WHICH words, the
 * shuffle decides the ORDER, so a session still reads in a varied order. Words equally overdue (a Learn batch is due all at once) are told apart at
 * random, not by their place in the dictionary. A backlog smaller than the cap is every due word, as before. The result is a snapshot: it is
 * never refreshed mid-session, however the underlying words change (the next session is drawn from what is due then).
 */
export function buildReviewSession(words: readonly Word[], now: Date, random?: () => number, size: number = REVIEW_SESSION_SIZE): readonly Word[] {
  const byOverdue = shuffle(dueWords(words, now), random).sort((a, b) => overdueMs(b, now) - overdueMs(a, now)) // a stable sort: ties stay in their shuffled order
  return Object.freeze(shuffle(byOverdue.slice(0, size), random))
}

/** The word as the rating left it (what the store holds right after): the card a re-queued copy shows is this, not the snapshot taken at the start. */
export function withUpdate(word: Word, update: ProgressUpdate): Word {
  return Object.freeze({ ...word, easeFactor: update.easeFactor, interval: update.interval, repetitions: update.repetitions, nextReview: update.nextReview })
}

/**
 * The session after an Again: the word, as the rating left it, goes to the very end, so it comes back in the same sitting (however few cards
 * are left, it is last). Every card that was in the session stays as it was, so the cursor keeps its place.
 *
 * A word is in the session REVIEW_MAX_SHOWINGS times at most: once where the session put it, then as its returns (after the Again, and after «Еще раз»
 * on the first return). On the last one it does not come back again: it is scheduled ten minutes out and returns on its own, in a later session,
 * and repeating it now would only trap the user. Every word adds a bounded number of cards, so a session always ends.
 *
 * Returns do not count against the session's REVIEW_SESSION_SIZE (they are a repeat, not a new word), but the session never holds more than
 * `ceiling` cards, the backstop on the whole session: past it the session is returned as it is, the word keeps its ten minutes, and it comes
 * due in a later session.
 */
export function requeueAgain(session: readonly Word[], updated: Word, ceiling: number = REVIEW_SESSION_CEILING): readonly Word[] {
  const key = wordKey(updated.esWord)
  if (session.filter((w) => wordKey(w.esWord) === key).length >= REVIEW_MAX_SHOWINGS) return session // shown enough: it leaves
  const next = [...session, updated]
  return next.length > ceiling ? session : Object.freeze(next)
}

/** Whether the card at `index` is a word that already had its turn in this session: it is back after an Again, and is checked with two answers, not rated with four. */
export function isReshown(session: readonly Word[], index: number): boolean {
  const key = wordKey(session[index].esWord)
  return session.slice(0, index).some((w) => wordKey(w.esWord) === key)
}

/** The SM-2 result of rating a word, shaped for the store and for user_progress. */
export function rateWord(word: Word, quality: Quality, now: Date): ProgressUpdate {
  const next = applyReview(word, quality, now)
  return {
    esWord: word.esWord,
    easeFactor: next.easeFactor,
    interval: next.interval,
    repetitions: next.repetitions,
    nextReview: next.nextReview,
  }
}

export interface RaterDeps {
  /** Optimistic: mirror the new state into the in-memory words right away. */
  applyProgress: (updates: readonly ProgressUpdate[]) => void
  applySettings: (patch: SettingsPatch) => void
  getSettings: () => UserSettings
  queue: {
    enqueueProgress: (update: ProgressUpdate) => void
    enqueueSettings: (patch: SettingsPatch) => void
  }
  /** The words as they are now, right after a rating (for "no review is due": a light day counts for the streak). */
  getWords?: () => readonly Word[]
  /** Optional: today's metrics row. Recording never throws, so it can't stand in the way of a rating. */
  metrics?: Pick<MetricsRecorder, 'recordReviewRating'>
  /** Optional: the review log (reviewLog.ts). Each rating becomes one row, after it has been applied and queued; logging never throws. */
  log?: ReviewLog
}

/** What the screen knows about a rating that the rating itself does not: which session it belongs to, and how long the card was in front of the user. */
export interface RatingContext {
  sessionId: string | null
  /** Milliseconds from the card being shown to the rating, or null if the screen cannot tell. */
  durationMs: number | null
}

/**
 * Handles a rating: applies it to the in-memory store immediately, queues the write, and counts the card toward today's streak (a settings
 * write only while the day has not counted yet: see dayPatch). `counted` is false for a card that is a repeat of a word already rated in this
 * session (a relearning re-queue): the same word rated Again and then Good is one card, not two. The rating itself is written either way.
 * With `context` (and a log in the deps) the rating is also written to the review log: one row per rating, a re-queued card's too, because each
 * is a real scheduling event. The log is written AFTER the rating is applied and queued, and nothing in it can stop that.
 */
export function createRater(deps: RaterDeps) {
  return function rate(word: Word, quality: Quality, now: Date = new Date(), counted: boolean = true, context?: RatingContext): ProgressUpdate {
    const update = rateWord(word, quality, now)
    deps.applyProgress([update])
    deps.queue.enqueueProgress(update)
    deps.log?.review({ word, rating: quality, update, sessionId: context?.sessionId ?? null, durationMs: context?.durationMs ?? null, now })

    // After the rating is applied, so "no review is due" sees it.
    recordCards(deps, counted ? 1 : 0, now)

    // The metrics row mirrors today's counters, which the streak does not touch.
    deps.metrics?.recordReviewRating(quality, now)

    return update
  }
}

/**
 * Handles the two answers on a word that is back after an Again. The Again has already taken what a lapse takes, so neither answer takes anything more:
 *  - remembered: the word is due tomorrow, its ease as the Again left it (recalledAfterAgain);
 *  - not yet, and it comes back at the end of this session (`comesBack`): nothing is written, the word is as it was;
 *  - not yet, and it has had its turns: only its date moves, ten minutes on (stillForgotten).
 * Each answer is a row in the review log (3 remembered, 1 not yet: what happened, for a scheduler to fit later), and the card was counted toward the day when the word
 * was first rated, so it is not counted again. Today's metrics row takes a remembered word as a review and leaves a «not yet» out: it is not a second lapse.
 */
export function createRechecker(deps: RaterDeps) {
  return function recheck(word: Word, remembered: boolean, comesBack: boolean, now: Date = new Date(), context?: RatingContext): ProgressUpdate {
    const unchanged = { easeFactor: word.easeFactor, interval: word.interval, repetitions: word.repetitions, nextReview: word.nextReview ?? new Date(now.getTime() + RELEARN_MS) }
    const next = remembered ? recalledAfterAgain(word, now) : comesBack ? unchanged : stillForgotten(word, now)
    const update: ProgressUpdate = { esWord: word.esWord, easeFactor: next.easeFactor, interval: next.interval, repetitions: next.repetitions, nextReview: next.nextReview }
    const writes = remembered || !comesBack
    if (writes) {
      deps.applyProgress([update])
      deps.queue.enqueueProgress(update)
    }
    deps.log?.review({ word, rating: remembered ? 3 : 1, update, sessionId: context?.sessionId ?? null, durationMs: context?.durationMs ?? null, now })
    recordCards(deps, 0, now) // the streak still asks whether a review is left (a light day)
    if (remembered) deps.metrics?.recordReviewRating(3, now)
    return update
  }
}

import { strings } from '../strings'

// Port of Word.applyReview / previewIntervalDays and the Learn "first interval" rule from the
// Flutter app, except for the Again rating: the Flutter app sent a lapsed word back to new, this one relearns it (see applyReview).
// Pure: callers pass `now`, nothing here reads the clock.

export interface Sm2Card {
  easeFactor: number
  /** Days. 0 means "not yet scheduled in days" (just learned, or relearning after an Again). */
  interval: number
  repetitions: number
}

export interface Sm2State extends Sm2Card {
  nextReview: Date
}

/** Plain integer rating: 1 = Again, 2 = Hard, 3 = Good, 4 = Easy. */
export type Quality = number

export const DEFAULT_EASE = 2.5
export const MIN_EASE = 1.3
/**
 * The longest a word is ever scheduled out: nine months. Past that an interval stops meaning anything — the person has either kept the word for
 * good or lost it, and "2y" on a button reads as a bug rather than a promise. It applies to every newly computed interval, so a word stored with a
 * longer one (from before this cap) keeps its date and comes under the cap at its next review. FSRS will need the same cap when it replaces SM-2.
 */
export const MAX_INTERVAL_DAYS = 270
/** An Again brings the word back after this long (and the Review session brings it back at its end, sooner). */
export const RELEARN_MINUTES = 10

const DAY_MS = 24 * 60 * 60 * 1000
export const RELEARN_MS = RELEARN_MINUTES * 60 * 1000

function clampQuality(quality: Quality): number {
  return Math.min(4, Math.max(1, Math.round(quality)))
}

function clampInterval(days: number): number {
  return Math.min(MAX_INTERVAL_DAYS, Math.max(1, Math.round(days)))
}

/** Whether a rating is an Again (anything at or below 1). */
export const isAgain = (quality: Quality): boolean => clampQuality(quality) <= 1

/**
 * The SM-2 step. An Again is a relearning step, not a reset to new: the word keeps one repetition (so it stays in Review's world, out of the
 * Learn pool, and takes no slot of the day's new words), the interval is 0 days, it is due again in RELEARN_MINUTES, and the ease factor drops as
 * it always did and stays lowered. The next Hard / Good / Easy then starts from the one-day base a word at interval 0 always has.
 */
export function applyReview(card: Sm2Card, quality: Quality, now: Date): Sm2State {
  const q = clampQuality(quality)
  const miss = 4 - q
  const easeFactor = Math.max(MIN_EASE, card.easeFactor + (0.1 - miss * (0.08 + miss * 0.02)))

  let interval: number
  let repetitions: number

  if (q <= 1) {
    interval = 0
    repetitions = 1
  } else {
    repetitions = card.repetitions + 1
    const base = card.interval === 0 ? 1 : card.interval
    // A word that has an interval in days always moves out by at least a day. Without that, rounding leaves it where it was: Hard on 1 or 2 days (1.2 and 2.4 round back),
    // and Good on 1 day once the ease is under 1.5. A person answering Hard honestly would see the word every day with no end. A word at interval 0 (just learned, or
    // relearning) starts from the one-day base, which is its first step, so it has no floor above that.
    const floor = card.interval === 0 ? 1 : card.interval + 1
    if (q === 2) interval = clampInterval(Math.max(base * 1.2, floor))
    else if (q === 3) interval = clampInterval(Math.max(base * easeFactor, floor))
    else {
      // Easy is always at least a day past Good (on the same card), so the two buttons never promise the same date: for a new word, with Good at 3 days, Easy was 3 as well.
      // At the cap the two meet, as they must: nothing goes past it.
      const good = applyReview(card, 3, now).interval
      interval = clampInterval(Math.max(base * easeFactor * 1.3, floor, good + 1))
    }
  }

  // Duration-style (n × 24h) like Flutter's Duration(days:), not calendar-day arithmetic. An Again is due in minutes, not days.
  const wait = q <= 1 ? RELEARN_MS : interval * DAY_MS
  return { easeFactor, interval, repetitions, nextReview: new Date(now.getTime() + wait) }
}

/**
 * «Помню» on a word that came back in the same sitting after an Again. The lapse is already in the word (lowered ease, interval 0), so this only schedules its first step:
 * tomorrow, the ease left as it is. It is not one of the four ratings: Hard would say tomorrow too but take the ease down a second time, Good would say two days.
 */
export function recalledAfterAgain(card: Sm2Card, now: Date): Sm2State {
  return { easeFactor: card.easeFactor, interval: 1, repetitions: card.repetitions + 1, nextReview: new Date(now.getTime() + DAY_MS) }
}

/** «Еще раз» when the word will not come back in this sitting: nothing about the word changes but its date, which is RELEARN_MINUTES from now, as the button says. */
export function stillForgotten(card: Sm2Card, now: Date): Sm2State {
  return { easeFactor: card.easeFactor, interval: card.interval, repetitions: card.repetitions, nextReview: new Date(now.getTime() + RELEARN_MS) }
}

/** The interval (days) a rating would produce — what the rating buttons preview. */
export function previewInterval(card: Sm2Card, quality: Quality): number {
  return applyReview(card, quality, new Date(0)).interval
}

/**
 * What a rating button says under its name: when the word comes back. An Again previews no days and is due in RELEARN_MINUTES; a day is "tomorrow"; up to two weeks it is days,
 * up to two months weeks, after that months (the cap is nine). One short line, so it fits on a button a quarter of the screen wide.
 */
export function formatWhen(days: number): string {
  const t = strings.interval.when
  if (days <= 0) return t.minutes(RELEARN_MINUTES)
  if (days === 1) return t.tomorrow
  if (days < 14) return t.days(days)
  if (days < 60) return t.weeks(Math.round(days / 7))
  return t.months(Math.round(days / 30))
}

/** A stored interval, as the word's own page shows it (days, then months and years; not a promise about when). */
export function formatInterval(days: number): string {
  const t = strings.interval
  if (days <= 0) return '—'
  if (days < 30) return t.days(days)
  if (days < 365) return t.months(Math.round(days / 30))
  return t.years(Math.round(days / 365))
}

/**
 * What finishing a Learn batch writes for each word: introduced (repetitions 1) but not yet
 * reviewed, due at the start of tomorrow in the device's LOCAL time. Persisted via toISOString().
 */
export function learnedState(now: Date): Sm2State {
  return {
    easeFactor: DEFAULT_EASE,
    interval: 0,
    repetitions: 1,
    // Field arithmetic: Date normalizes month/year overflow and DST can't land it on the wrong day.
    nextReview: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1),
  }
}

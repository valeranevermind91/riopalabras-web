import { strings } from '../strings'
import { localDateKey } from './dates'
import { lastDays } from './metrics'
import type { UserSettings } from './types'

// Home's week of dots: which of the last days user_daily_metrics says were active (some card done: a pale dot), and which of them counted toward the streak
// (the day's bar was reached: a filled dot). The streak NUMBER is not derived from the dots: it is the stored streak in the settings, see computeStreak.

/** The weekday letter of a local `YYYY-MM-DD` date (taken from the date itself, never from "today"). */
export function weekdayLetter(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const jsDay = new Date(y, m - 1, d).getDay() // 0 = Sunday
  return strings.home.weekdays[(jsDay + 6) % 7] // one letter per weekday, Monday first, in the interface language
}

export interface Dot {
  date: string
  letter: string
  /** Some activity that day (the server's rows, or this device's row for today), or the day counted. */
  active: boolean
  /** The day counted toward the streak: its bar was reached. A counted day is always active. */
  counted: boolean
  today: boolean
}

/** Days shown as dots. */
export const DOT_COUNT = 7

/**
 * The days that counted toward the streak, among the last `count`: the run the stored streak describes, which ends on streak_last_activity_date and is streak_count
 * days long (a day counts once its bar is reached, see dayPatch). No per-day count of cards is stored, but the stored streak says exactly which days of the LATEST run
 * counted, broken or not: a run that ended on Wednesday still marks Monday to Wednesday on Friday. A day of an earlier run, before a gap, is not known to have counted.
 */
export function countedDays(settings: Pick<UserSettings, 'streakCount' | 'streakLastActivityDate'>, count: number = DOT_COUNT): ReadonlySet<string> {
  const last = settings.streakLastActivityDate
  const match = last ? /^(\d{4})-(\d{2})-(\d{2})/.exec(last) : null
  if (!match || !(settings.streakCount >= 1)) return new Set()
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const days = new Set<string>()
  for (let i = 0; i < Math.min(settings.streakCount, count); i++) days.add(localDateKey(new Date(y, m - 1, d - i))) // field arithmetic: a DST change cannot land on the wrong day
  return days
}

/**
 * The last `count` days (default: the week of dots), oldest first and today last. A day is active when the
 * server's rows say so; today is also active when this device's own row for today does (the server may not have it yet). A day in `counted` is active whatever the rows say.
 */
export function activityDots(now: Date, active: ReadonlySet<string>, todayActiveLocally: boolean, count: number = DOT_COUNT, counted: ReadonlySet<string> = new Set()): Dot[] {
  const days = lastDays(now, count)
  return days.map((date, i) => ({
    date,
    letter: weekdayLetter(date),
    active: active.has(date) || counted.has(date) || (i === days.length - 1 && todayActiveLocally),
    counted: counted.has(date),
    today: i === days.length - 1,
  }))
}

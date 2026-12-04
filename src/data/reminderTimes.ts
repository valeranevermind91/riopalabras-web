// The times of day a person chooses for their reminders. The rules are the proxy's (riopalabras-proxy reminder-slots.js and sql/reminders-slots.sql; the database refuses anything
// else), written once more here so that the screen never offers a time the server would refuse:
//   - a time is 'HH:00' or 'HH:30' on the person's own clock;
//   - one to three of them, strictly ascending (sorted and distinct), at least two hours apart, the gap counted round the clock too (the last of the day and the first of the next).

export const MAX_TIMES = 3
export const MIN_GAP_MINUTES = 120
const STEP_MINUTES = 30
const DAY_MINUTES = 24 * 60
/** The time of a reminder until the person chooses another: the evening one. */
export const DEFAULT_TIMES: readonly string[] = ['20:00']
/** When a new time is added, it is this long after the latest one (wrapping past midnight), if that is allowed. */
const ADD_AFTER_MINUTES = 180

const TIME = /^([01][0-9]|2[0-3]):(00|30)$/

/** Every time a person can pick, 00:00 to 23:30. */
export const ALL_TIMES: readonly string[] = Array.from({ length: DAY_MINUTES / STEP_MINUTES }, (_, i) => timeOf(i * STEP_MINUTES))

export function minutesOf(text: unknown): number | null {
  const m = typeof text === 'string' ? TIME.exec(text) : null
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

export function timeOf(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** True for a list of times a person may have. */
export function validTimes(times: unknown): times is string[] {
  if (!Array.isArray(times) || times.length < 1 || times.length > MAX_TIMES) return false
  const minutes = times.map(minutesOf)
  if (minutes.some((m) => m === null)) return false
  const m = minutes as number[]
  for (let i = 1; i < m.length; i++) if (m[i] - m[i - 1] < MIN_GAP_MINUTES) return false // also false when not ascending
  if (m.length > 1 && m[0] + DAY_MINUTES - m[m.length - 1] < MIN_GAP_MINUTES) return false
  return true
}

/** The list sorted by the time of day. (Entries that are not times are left out: nothing here makes a bad list good.) */
export function sortTimes(times: readonly string[]): string[] {
  return times.filter((t) => minutesOf(t) !== null).sort((a, b) => (minutesOf(a) as number) - (minutesOf(b) as number))
}

/** The times as the database sent them: the row's own when they are good, else the evening one. */
export function timesFromRow(raw: unknown): string[] {
  return validTimes(raw) ? [...raw] : [...DEFAULT_TIMES]
}

/** The times that may be chosen for one of the rows, given the OTHER rows' times: every time that keeps the whole list valid. Always includes the row's own, if it is one of them. */
export function choosableTimes(others: readonly string[]): string[] {
  return ALL_TIMES.filter((t) => validTimes(sortTimes([...others, t])))
}

/**
 * The time a new row starts with: the first allowed one, looking from three hours after the latest time and wrapping past midnight; null when no time is allowed (the list is full, or
 * so tight that nothing fits).
 */
export function nextTime(times: readonly string[]): string | null {
  if (times.length >= MAX_TIMES || times.length === 0) return null
  const last = Math.max(...times.map((t) => minutesOf(t) ?? 0))
  for (let step = 0; step < DAY_MINUTES / STEP_MINUTES; step++) {
    const candidate = timeOf((last + ADD_AFTER_MINUTES + step * STEP_MINUTES) % DAY_MINUTES)
    if (validTimes(sortTimes([...times, candidate]))) return candidate
  }
  return null
}

/** The list with the time at `index` changed to `time`, sorted. Null when the result would not be a valid list. */
export function withTime(times: readonly string[], index: number, time: string): string[] | null {
  const next = sortTimes(times.map((t, i) => (i === index ? time : t)))
  return validTimes(next) ? next : null
}

/** The list without the time at `index`, or null when that would leave none (a reminder with no time is a reminder that is off). */
export function withoutTime(times: readonly string[], index: number): string[] | null {
  return times.length <= 1 ? null : times.filter((_, i) => i !== index)
}

/** The list with a new time added (the one `nextTime` finds), sorted; null when none can be added. */
export function withAddedTime(times: readonly string[]): string[] | null {
  const time = nextTime(times)
  return time === null ? null : sortTimes([...times, time])
}

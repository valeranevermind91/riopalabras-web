import { minutesOf, sortTimes, timeOf } from './reminderTimes'

// The time offered for the reminder at the end of a person's first lesson (components/FirstBatchDone.tsx): the time they are studying at now, since that is a time of day
// they have just shown they have. All on the device's clock, which is the clock the reminder goes by.

const STEP_MINUTES = 30
/** No time from this hour to the morning one is offered: it is not a time to be messaged at. */
const NIGHT_FROM_HOUR = 23
const NIGHT_UNTIL_HOUR = 7
const EVENING = '20:00'
const COMMON_TIMES = ['13:00', '18:00', EVENING, '21:00']
const MORNING = '09:00'
const CHIPS = 5

/** Now, to the nearest half hour; the evening time when that falls at night (23:00 or later, or before 7:00). */
export function firstOfferTime(now: Date): string {
  const rounded = Math.round((now.getHours() * 60 + now.getMinutes()) / STEP_MINUTES) * STEP_MINUTES
  if (rounded >= NIGHT_FROM_HOUR * 60 || rounded < NIGHT_UNTIL_HOUR * 60) return EVENING
  return timeOf(rounded)
}

/** The times to choose from without opening the full list: the offered one and the usual ones, in the order of the day. */
export function offerTimeChips(offered: string): string[] {
  const chips = [...new Set([offered, ...COMMON_TIMES])]
  if (chips.length < CHIPS && !chips.includes(MORNING)) chips.push(MORNING)
  return sortTimes(chips)
}

/** '09:30' as it is said: 9:30. */
export const shownTime = (time: string): string => (minutesOf(time) === null ? time : time.replace(/^0/, ''))

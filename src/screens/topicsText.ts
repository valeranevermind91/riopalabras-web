import { getLanguage } from '../lib/language'
import { strings } from '../strings'
import type { Topic } from '../data/topics'

/** A topic's name in the interface language. */
export const topicName = (topic: Topic): string => (getLanguage() === 'ru' ? topic.ru : topic.en)

/** "about 3 days" / "about 2 weeks", or null when no time can be named (the daily goal is off). */
export function timeText(days: number | null): string | null {
  if (days === null) return null
  const d = Math.max(1, days)
  return d < 14 ? strings.topics.confirm.about(d, 'days') : strings.topics.confirm.about(Math.round(d / 7), 'weeks')
}

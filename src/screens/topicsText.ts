import { getLanguage } from '../lib/language'
import { strings } from '../strings'
import type { Topic } from '../data/topics'
import type { MixEffect } from '../data/topicMix'

/** A topic's name in the interface language. */
export const topicName = (topic: Topic): string => (getLanguage() === 'ru' ? topic.ru : topic.en)

/** "about 3 days" / "about 2 weeks", or null when no time can be named (the daily goal is off). */
export function timeText(days: number | null): string | null {
  if (days === null) return null
  const d = Math.max(1, days)
  return d < 14 ? strings.topics.confirm.about(d, 'days') : strings.topics.confirm.about(Math.round(d / 7), 'weeks')
}

/** What the mixer says the settings mean in practice, as sentences (src/data/topicMix.ts mixEffect has the figures). */
export function effectText(effect: MixEffect): string {
  const e = strings.topics.mixer.effect
  const levels = strings.topics.mixer.levels
  if (effect.kind === 'noGoal') return e.noGoal
  if (effect.kind === 'tooSmall') return e.tooSmall(effect.goal)
  if (effect.kind === 'allOff') return e.allOff
  const first =
    effect.phraseStep === 0
      ? e.wordsOnly(effect.goal, effect.total)
      : e.withPhrases(effect.goal, effect.total, effect.phraseStep === 1 ? e.phrasesSometimes : e.phrases(effect.phraseLow, effect.phraseHigh))
  const second = effect.emphasis === 'important' ? e.important(levels[levels.length - 1], levels[2]) : effect.emphasis === 'custom' ? e.custom : e.even
  return [first, second, effect.queued ? e.queued : null].filter(Boolean).join(' ')
}

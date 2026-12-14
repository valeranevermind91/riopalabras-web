import { canStar } from './starred'
import type { SettingsPatch, UserSettings, Word } from './types'

// The one-time hints: the coach-mark tour on Home (new people), the bubble on Home's Word of the day row (people who already learn), the bubble on a word's "add to the
// learning queue" button, and the two bubbles on the rating buttons in Review. What was shown is remembered in one key of the settings blob, a list of ids (like whats_new_seen): it follows the account across devices, and
// "Show hints again" in Settings removes the key.

/** The settings-blob key: a list of the ids below (and any a later version adds; they are kept). */
export const HINTS_SEEN_KEY = 'hints_seen'

export type HintId = 'tour' | 'home-wotd' | 'word-queue' | 'review-rating' | 'review-spacing' | 'bot-card' | 'topics-card' | 'topics-row' | 'intro-start'

// ('intro-start' is not a hint: it marks a person who was taken from the intro straight into their first lesson, so that their first visit to Home still has the tour.)

/** What the tour covers: seeing or skipping it also counts as seeing the bubble on the Word of the day, which it already explained. */
export const TOUR_FLAGS: readonly HintId[] = ['tour', 'home-wotd']

/** Whether Home still shows the card about the bot: until it was closed or its button pressed (it is written the same way as a hint seen, and "Show hints again" brings it back). */
export const botCardShown = (settings: Pick<UserSettings, 'hintsSeen'>): boolean => !seen(settings, 'bot-card')

/**
 * Whether Home still shows the card that asks the person to set up their topics (people who learned before the mixer, once the topic_sets flag is on): until it was closed, its button
 * pressed, the mixer opened, or the intro's topics step finished (all of them write the same hint). While it shows, the card about the bot waits.
 */
export const topicsCardShown = (settings: Pick<UserSettings, 'hintsSeen'>): boolean => !seen(settings, 'topics-card')

/** The ids in the blob's value, once each; anything that is not a list of strings is none. */
export function parseHintsSeen(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((v): v is string => typeof v === 'string'))]
}

const seen = (settings: Pick<UserSettings, 'hintsSeen'>, id: HintId) => settings.hintsSeen.includes(id)

/** The patch that marks hints as seen (read from the latest settings), or null when all of them already are. */
export function hintSeenPatch(settings: Pick<UserSettings, 'hintsSeen'>, ...ids: readonly HintId[]): SettingsPatch | null {
  const add = ids.filter((id) => !seen(settings, id))
  return add.length === 0 ? null : { [HINTS_SEEN_KEY]: [...settings.hintsSeen, ...add] }
}

/** "Show hints again": the key goes out of the blob (a null value removes a key). */
export const hintsResetPatch = (): SettingsPatch => ({ [HINTS_SEEN_KEY]: null })

/** Whether the person has started learning: some word has been through Learn (hiding or starring words is not that). */
export const hasProgress = (words: readonly Pick<Word, 'repetitions'>[]): boolean => words.some((w) => w.repetitions > 0)

export type HomeHint = 'tour' | 'wotd' | 'topics'

/**
 * What Home shows once, decided when it first has the data: the tour for a person with no progress, or who went from the intro into the first lesson (and has not had it), the bubble on the Word of the day for one who already
 * learns (who has had neither; the tour covers the bubble). `replay` is "Show hints again": the tour, whatever the progress. When neither of those is due, and the «Your topics» row is
 * on Home (`topicsRow`: the flag is on and the card that asks to set the topics up is not what is shown), the one-time bubble on that row, if it has not been shown: never together with
 * the tour or the other bubble, so the next visit is when a new person meets it.
 */
export function homeHint({ words, settings, replay, topicsRow = false }: { words: readonly Pick<Word, 'repetitions'>[]; settings: Pick<UserSettings, 'hintsSeen'>; replay: boolean; topicsRow?: boolean }): HomeHint | null {
  if (replay) return 'tour'
  const first: HomeHint | null = seen(settings, 'tour') ? null : !hasProgress(words) || seen(settings, 'intro-start') ? 'tour' : seen(settings, 'home-wotd') ? null : 'wotd'
  if (first) return first
  return topicsRow && !seen(settings, 'topics-row') ? 'topics' : null
}

/** The two bubbles on the rating buttons in Review, in the order they come: what the buttons are for, then why the words come back when they do. */
export const REVIEW_HINTS = ['review-rating', 'review-spacing'] as const
export type ReviewHint = (typeof REVIEW_HINTS)[number]

/** The first of the Review bubbles the person has not seen (one at a time; the next comes on the next card), or null when they have seen both. */
export const reviewHint = (settings: Pick<UserSettings, 'hintsSeen'>): ReviewHint | null => REVIEW_HINTS.find((id) => !seen(settings, id)) ?? null

/** Whether a word's page shows the bubble on its queue button: the button is there (a word Learn can still teach, not queued yet) and the bubble has not been shown. */
export const wordQueueHint = ({ word, settings }: { word: Word; settings: Pick<UserSettings, 'hintsSeen'> }): boolean => canStar(word) && !word.isFavorite && !seen(settings, 'word-queue')

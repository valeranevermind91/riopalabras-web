import { describe, expect, it } from 'vitest'
import { highlightTarget } from './headword'
import { clozeTarget } from './practice'
import { applyFavoriteFlag, applyFlagLists, applyProgressUpdates, applySettingsPatch, upsertCustomWord } from './mutations'
import { parseSettings } from './settings'
import type { Word } from './types'

function word(esWord: string, rank: number, overrides: Partial<Word> = {}): Word {
  return Object.freeze({
    esWord,
    gender: null,
    esRioplatense: null,
    aliases: [],
    rio: null,
    fallbackExample: null,
    enTranslation: 'x',
    ruTranslation: 'y',
    exampleSentence: '',
    exampleTranslationEn: '',
    exampleTranslationRu: '',
    wordFormInExample: null,
    isRioplatenseVariant: false,
    region: null,
    register: null,
    esStandard: null,
    pos: 'n',
    frequency: 1000 - rank,
    rank,
    easeFactor: 2.5,
    interval: 0,
    repetitions: 0,
    nextReview: null,
    isFavorite: false,
    starredAt: null,
    isHidden: false,
    isCustom: false,
    isEnriched: true,
    ...overrides,
  })
}

describe('applyProgressUpdates', () => {
  const words = [word('casa', 1), word('Hacienda', 2), word('perro', 3)]
  const due = new Date('2026-10-03T03:00:00.000Z')

  it('updates matching words, case-insensitively, keeping order and other words by reference', () => {
    const next = applyProgressUpdates(words, [
      { esWord: 'hacienda', easeFactor: 2.5, interval: 0, repetitions: 1, nextReview: due },
    ])
    expect(next.map((w) => w.esWord)).toEqual(['casa', 'Hacienda', 'perro'])
    expect(next[0]).toBe(words[0])
    expect(next[2]).toBe(words[2])
    expect(next[1]).toMatchObject({ repetitions: 1, interval: 0, easeFactor: 2.5, nextReview: due, esWord: 'Hacienda' })
  })

  it('does not mutate the input list or its words', () => {
    applyProgressUpdates(words, [{ esWord: 'casa', easeFactor: 2, interval: 3, repetitions: 4, nextReview: due }])
    expect(words[0].repetitions).toBe(0)
  })

  it('returns frozen words', () => {
    const next = applyProgressUpdates(words, [{ esWord: 'casa', easeFactor: 2, interval: 3, repetitions: 4, nextReview: due }])
    expect(Object.isFrozen(next[0])).toBe(true)
    expect(Object.isFrozen(next)).toBe(true)
  })

  it('returns the same list when there is nothing to apply, and ignores unknown words', () => {
    expect(applyProgressUpdates(words, [])).toBe(words)
    const next = applyProgressUpdates(words, [{ esWord: 'zzz', easeFactor: 2, interval: 3, repetitions: 4, nextReview: due }])
    expect(next.every((w, i) => w === words[i])).toBe(true)
  })
})

describe('applySettingsPatch', () => {
  it('merges over the blob, re-parses typed fields and keeps unknown keys', () => {
    const settings = parseSettings({ daily_new_word_limit: 12, some_future_key: { a: 1 } })
    const next = applySettingsPatch(settings, { streak_count: 5, streak_last_activity_date: '2026-10-02' })
    expect(next.streakCount).toBe(5)
    expect(next.streakLastActivityDate).toBe('2026-10-02')
    expect(next.dailyNewWordLimit).toBe(12)
    expect(next.raw).toEqual({
      daily_new_word_limit: 12,
      some_future_key: { a: 1 },
      streak_count: 5,
      streak_last_activity_date: '2026-10-02',
    })
  })

  it('does not mutate the previous settings', () => {
    const settings = parseSettings({ streak_count: 1 })
    applySettingsPatch(settings, { streak_count: 2 })
    expect(settings.streakCount).toBe(1)
    expect(settings.raw).toEqual({ streak_count: 1 })
  })
})

describe('applyFlagLists (favorites / hidden words recovered in the background)', () => {
  const words = [word('casa', 1), word('Perro', 2), word('gato', 3)]

  it('marks the listed words by key, case-insensitively, and leaves the others and the input untouched', () => {
    const next = applyFlagLists(words, { favorites: ['CASA'], hidden: ['perro', 'orphan'] })
    expect(next.map((w) => [w.esWord, w.isFavorite, w.isHidden])).toEqual([
      ['casa', true, false],
      ['Perro', false, true],
      ['gato', false, false],
    ])
    expect(next[2]).toBe(words[2]) // unchanged words keep their identity
    expect(words.every((w) => !w.isFavorite && !w.isHidden)).toBe(true)
  })

  it('returns the same list when there is nothing to apply, and never un-marks a word', () => {
    expect(applyFlagLists(words, {})).toBe(words)
    expect(applyFlagLists(words, { favorites: [], hidden: [] })).toBe(words)
    const flagged = [word('casa', 1, { isFavorite: true, isHidden: true })]
    expect(applyFlagLists(flagged, { favorites: ['otra'] })[0].isHidden).toBe(true)
    expect(applyFlagLists(flagged, { favorites: ['casa'] })[0]).toBe(flagged[0]) // already flagged: the same word object
  })

  it('carries the time each recovered star was set, and keeps the time a word already had', () => {
    const at = Date.parse('2026-10-01T10:00:00Z')
    const next = applyFlagLists(words, { favorites: ['casa'], favoriteTimes: { casa: at, gato: at + 1 } })
    expect(next[0].starredAt).toBe(at)
    expect(next[2].starredAt).toBeNull() // gato has a time but is not a favourite
    const kept = applyFlagLists([word('casa', 1, { isFavorite: true, starredAt: 5 })], { favorites: ['casa'], favoriteTimes: { casa: at } })
    expect(kept[0].starredAt).toBe(5)
  })
})

describe('applyFavoriteFlag (the star, optimistic)', () => {
  const words = [word('casa', 1), word('Perro', 2)]

  it('stamps the moment a star is set and clears the stamp when it is taken off', () => {
    const on = applyFavoriteFlag(words, ['perro'], true, 1234)
    expect(on[1]).toMatchObject({ isFavorite: true, starredAt: 1234 })
    expect(on[0]).toBe(words[0])
    const off = applyFavoriteFlag(on, ['PERRO'], false, 9999)
    expect(off[1]).toMatchObject({ isFavorite: false, starredAt: null })
  })

  it('does not restamp a word that is already starred, and returns the same list when nothing changes', () => {
    const on = applyFavoriteFlag(words, ['casa'], true, 100)
    expect(applyFavoriteFlag(on, ['casa'], true, 200)).toBe(on)
    expect(applyFavoriteFlag(on, ['Perro'], false, 200)).toBe(on)
  })
})

describe('upsertCustomWord: an edited custom word takes the form of its new sentence', () => {
  const mine = (overrides: Partial<Word> = {}) =>
    word('bancar', 1, { isCustom: true, rank: null, repetitions: 3, exampleSentence: 'Te banco siempre.', wordFormInExample: 'banco', ...overrides })

  // "Laburo" -> "laburé": no fallback of the highlight finds one from the other (not the headword, not a word that starts with either)
  const before = mine({ esWord: 'laburar', exampleSentence: 'Laburo mucho en verano.', wordFormInExample: 'Laburo' })
  const edited = mine({ esWord: 'laburar', exampleSentence: 'Ayer laburé hasta tarde.', wordFormInExample: 'laburé' })

  it('the stored form follows the sentence', () => {
    expect(upsertCustomWord([before], edited)[0].wordFormInExample).toBe('laburé')
  })

  it('so the card highlights the new sentence, and Cloze can blank it, without a reload', () => {
    const after = upsertCustomWord([before], edited)[0]
    const { sentence, range } = highlightTarget(after)
    expect(range, 'the new form is highlighted').not.toBeNull()
    expect(sentence.slice(range!.start, range!.end)).toBe('laburé')
    expect(clozeTarget(after)?.target).toBe('laburé')
  })

  it('a sentence edited by hand that no longer holds the form leaves no form behind', () => {
    const after = upsertCustomWord([mine()], mine({ exampleSentence: 'Me bancó toda la vida.', wordFormInExample: null }))[0]
    expect(after.wordFormInExample).toBeNull()
  })

  it('what is not content stays: progress and flags are the existing word\'s', () => {
    const after = upsertCustomWord([mine({ isFavorite: true })], mine({ exampleSentence: 'Hay que bancarlo.', wordFormInExample: 'bancarlo', repetitions: 0 }))[0]
    expect(after.repetitions).toBe(3)
    expect(after.isFavorite).toBe(true)
  })
})

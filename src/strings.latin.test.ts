import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { WHATS_NEW } from './data/whatsNew'
import { ru } from './strings.ru'

/**
 * No English in the Russian interface's names. The three modes, the two exercises and the word list are called «Учить», «Повторить», «Практика», «Пары», «Пропуски» and «Слова»
 * in Russian (the English names stay English), and a Russian string that goes back to «Learn», «Review», «Matching» or the Spanish «parejas» under a tile fails here.
 *
 * Titles and tile labels may hold Latin letters only for a proper name (the app's own: Riopalabras).
 */

/** Latin words a Russian title or tile label may contain: proper names. */
const PROPER_NAMES = ['Riopalabras']

/** The English names of the modes, which the Russian interface does not use anywhere. */
const ENGLISH_MODE_NAMES = /\b(Learn|Review|Practice|Matching|Cloze|Words)\b/

const latinWords = (text: string): string[] => text.match(/[A-Za-z][A-Za-z'’-]*/g) ?? []
const unexpected = (text: string): string[] => latinWords(text).filter((w) => !PROPER_NAMES.includes(w))

/** Every string in the Russian strings that is a title, a heading, a name or a button/tile label, with where it is (functions are left out: their text is checked in the source below). */
function names(node: unknown, path: string[] = []): Array<[string, string]> {
  // the Debug tool is English in both languages, on purpose (strings.test.ts: `ru.debug` is `en.debug`)
  if (path.join('.') === 'debug') return []
  if (typeof node === 'string') {
    const key = path[path.length - 1] ?? ''
    return /^(title|label|heading|name)$|(Title|Label|Heading|Button)$/.test(key) ? [[path.join('.'), node]] : []
  }
  if (node && typeof node === 'object') return Object.entries(node).flatMap(([k, v]) => names(v, [...path, k]))
  return []
}

describe('Russian strings: no Latin words in tiles and titles (except proper names)', () => {
  it('the Home tiles, and the line under each, are Russian words', () => {
    const t = ru.home.tiles
    expect([t.learn.label, t.review.label, t.practice.label, t.matching.label, t.cloze.label]).toEqual(['Учить', 'Повторить', 'Практика', 'Пары', 'Пропуски'])
    expect([t.learn.sub, t.review.sub, t.practice.sub, t.matching.sub, t.cloze.sub]).toEqual(['новые слова', 'вспомнить выученное', 'упражнения', 'слово и перевод', 'вставьте слово'])
    for (const text of [t.learn.label, t.learn.sub, t.review.label, t.review.sub, t.practice.label, t.practice.sub, t.matching.label, t.matching.sub, t.cloze.label, t.cloze.sub, ru.home.wordsButton]) {
      expect(latinWords(text), text).toEqual([])
    }
  })

  it('no title, heading, name or button/tile label has a Latin word that is not a proper name', () => {
    const found = names(ru).filter(([, text]) => unexpected(text).length > 0)
    expect(found).toEqual([])
    // and the walk really finds them: it is not passing by finding nothing
    const all = names(ru).map(([path]) => path)
    expect(all).toContain('home.tiles.learn.label')
    expect(all).toContain('words.title')
    expect(all).toContain('learn.title')
    expect(all).toContain('review.title')
    expect(all).toContain('practice.matchingTitle')
    expect(all).toContain('practice.clozeButton')
    expect(all.length).toBeGreaterThan(40)
  })

  it('the app\'s own name is the one Latin word a title may have', () => {
    const withName = names(ru).filter(([, text]) => latinWords(text).includes('Riopalabras'))
    expect(withName.length).toBeGreaterThan(0)
    expect(withName.every(([, text]) => unexpected(text).length === 0)).toBe(true)
  })

  it('the English mode names appear nowhere in the Russian text: not in a sentence, a function, a hint or a What\'s new entry', () => {
    const lines = readFileSync('src/strings.ru.ts', 'utf8')
      .split('\n')
      .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
      .map((l, i) => [i + 1, l] as const)
    const offending = lines.filter(([, l]) => ENGLISH_MODE_NAMES.test(l.replace(/\/\/.*$/, ''))).map(([n, l]) => `${n}: ${l.trim().slice(0, 120)}`)
    expect(offending).toEqual([])

    const news = WHATS_NEW.flatMap((e) => [e.ru.title, e.ru.text]).filter((t) => ENGLISH_MODE_NAMES.test(t))
    expect(news).toEqual([])
  })

  it('under Matching and Cloze the Russian interface shows a Russian line, never the Spanish word', () => {
    expect(ru.home.tiles.matching.sub).not.toMatch(/parejas/i)
    expect(ru.home.tiles.cloze.sub).not.toMatch(/completar/i)
    expect(ru.home.tiles.matching.sub).toMatch(/^[а-я ]+$/)
    expect(ru.home.tiles.cloze.sub).toMatch(/^[а-я ]+$/)
  })

  // A sitting is «занятие» in Russian, not the borrowed word: in no string, function, help text or What's new entry, in any case or ending.
  it('no «сесси» anywhere in the Russian interface', () => {
    const borrowed = /сесси/i
    const lines = readFileSync('src/strings.ru.ts', 'utf8')
      .split('\n')
      .map((l, i) => [i + 1, l.replace(/(^\s*(\/\/|\*|\/\*).*)|(\s\/\/ .*$)/, '')] as const)
    expect(lines.filter(([, l]) => borrowed.test(l)).map(([n, l]) => `${n}: ${l.trim().slice(0, 120)}`)).toEqual([])
    expect(WHATS_NEW.flatMap((e) => [e.ru.title, e.ru.text]).filter((t) => borrowed.test(t))).toEqual([])
    // the screens that say a sitting is over, and the help that names the two buttons of a word that is back
    expect([ru.review.sessionDone, ru.practice.groupComplete, ru.practice.sessionComplete]).toEqual(Array(3).fill('Занятие завершено'))
    expect([ru.practice.nextGroup, ru.practice.newSession]).toEqual(Array(2).fill('Новое занятие'))
    expect(JSON.stringify(ru)).toContain(`Если слово вернулось в том же занятии, кнопок две: «${ru.review.recheck.again}» и «${ru.review.recheck.remember}».`)
  })

  it('the mixer\'s saved toast names the tile as the Russian tile is named', () => {
    expect(ru.topics.mixer.saved(ru.home.tiles.learn.label)).toBe('Сохранено. Изменения сработают в следующий раз, когда откроете «Учить» — уже сегодня.')
  })
})

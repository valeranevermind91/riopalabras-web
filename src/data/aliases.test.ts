import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { makeWord } from '../testing/makeWord'
import { parseWordAliases } from './aliases'
import { findDuplicate } from './customWords'
import { parseDictionary } from './dictionary'
import { headword, highlightTarget } from './headword'
import { parseFallbackExamples, parseRioOverlay } from './rio'
import { rowTitle } from './rowTitle'
import { searchWords } from './search'
import { clozeTarget } from './practice'
import { wordOfTheDayPool } from './wordOfDay'
import { en } from '../strings'
import { ru } from '../strings.ru'

// «chancho» is a real word (mostly Argentine) and «cerdo» is the word the card teaches in Uruguay (see dictionaryCorrections.test.ts). An alias is FOUND, never taught.

const file = JSON.parse(readFileSync('public/word_aliases.json', 'utf8'))
const raw = JSON.parse(readFileSync('public/words_enriched.json', 'utf8'))
const real = parseDictionary(
  raw,
  parseRioOverlay(JSON.parse(readFileSync('public/rio_overlay.json', 'utf8'))),
  parseFallbackExamples(JSON.parse(readFileSync('public/examples_fallback.json', 'utf8'))),
  null,
  parseWordAliases(file),
)
const cerdo = real.find((w) => w.esWord === 'cerdo')!

describe('the aliases file', () => {
  it('is { v: 1, e: { chancho: cerdo, borracha: borracho } }, and every alias points at a dictionary word and is not a dictionary word itself', () => {
    expect(file).toEqual({ v: 1, e: { chancho: 'cerdo', borracha: 'borracho' } })
    const keys = new Set(raw.map((e: { es_word: string }) => e.es_word.toLowerCase()))
    for (const [alias, target] of Object.entries(file.e as Record<string, string>)) {
      expect(keys.has(target), `${alias} -> ${target}`).toBe(true)
      expect(keys.has(alias.toLowerCase()), `${alias} is a word of its own`).toBe(false)
    }
  })

  it('is read into { word key -> aliases }; anything that is not the file is null; malformed entries and an alias equal to its word are skipped', () => {
    expect(parseWordAliases(file)!.get('cerdo')).toEqual(['chancho'])
    for (const bad of [null, 'x', [], {}, { v: 2, e: {} }, { v: 1 }, { v: 1, e: [] }]) expect(parseWordAliases(bad)).toBeNull()
    const map = parseWordAliases({ v: 1, e: { chancho: 'cerdo', marrano: 'cerdo', Cerdo: 'cerdo', x: 5, '': 'cerdo', y: '' } })!
    expect([...map.keys()]).toEqual(['cerdo'])
    expect(map.get('cerdo')).toEqual(['chancho', 'marrano'])
  })

  it('reaches the word, and not a word that has none', () => {
    expect(cerdo.aliases).toEqual(['chancho'])
    expect(real.filter((w) => w.aliases.length > 0).map((w) => w.esWord)).toEqual(['cerdo', 'borracho'])
  })
})

describe('found by the alias, never taught by it', () => {
  // «borracha» had its own card until 13 December; it is a form of «borracho».
  it('«borracha» is found as borracho: by the search and by the duplicate check', () => {
    expect(searchWords(real, 'borracha')[0]).toMatchObject({ via: 'alias', word: { esWord: 'borracho' } })
    expect(findDuplicate(real, 'Borracha')).toMatchObject({ via: 'alias', word: { esWord: 'borracho' } })
  })

  it('the Words search finds cerdo for chancho (exact, prefix, without accents), after a word that is chancho itself and before a translation', () => {
    for (const q of ['chancho', 'chanch', 'CHANCHO ']) {
      const hit = searchWords(real, q, 8, { translations: true }).find((h) => h.word.esWord === 'cerdo')
      expect(hit?.via, q).toBe('alias')
    }
    const other = [makeWord('chancho', { rank: 5000 }), cerdo]
    expect(searchWords(other, 'chancho').map((h) => [h.word.esWord, h.via])).toEqual([['chancho', 'es_word'], ['cerdo', 'alias']])
    expect(searchWords(real, 'pig', 8, { translations: true }).find((h) => h.word.esWord === 'cerdo')?.via).toBe('en')
  })

  it('the row says why it is there: cerdo, with chancho beside it', () => {
    expect(rowTitle(cerdo, 'alias')).toEqual({ title: 'cerdo', alt: 'chancho' })
    expect(rowTitle(cerdo, 'es_word')).toEqual({ title: 'cerdo', alt: null })
  })

  it('adding «chancho» as an own word is a duplicate of cerdo, in any case; an exact word still wins; cerdo itself is the word', () => {
    expect(findDuplicate(real, 'chancho')).toMatchObject({ via: 'alias', word: { esWord: 'cerdo' } })
    expect(findDuplicate(real, '  Chancho ')).toMatchObject({ via: 'alias', word: { esWord: 'cerdo' } })
    expect(findDuplicate(real, 'cerdo')).toMatchObject({ via: 'es_word' })
    expect(findDuplicate([makeWord('chancho'), cerdo], 'chancho')).toMatchObject({ via: 'es_word', word: { esWord: 'chancho' } })
    expect(findDuplicate(real, 'chanchito')).toBeNull()
  })

  it('the message says another name, in both languages', () => {
    expect(en.words.form.duplicate('chancho', 'cerdo', 'alias')).toBe('“chancho” is already in your words, as another name for “cerdo”.')
    expect(ru.words.form.duplicate('chancho', 'cerdo', 'alias')).toBe('Слово «chancho» уже есть в вашем списке: это другое название слова «cerdo».')
  })

  it('the card is not touched: cerdo leads, the example, Cloze and the word of the day are cerdo, and chancho is nowhere on it', () => {
    expect(headword(cerdo).text).toBe('cerdo')
    const { sentence, range } = highlightTarget(cerdo)
    expect(sentence.slice(range!.start, range!.end)).toBe('cerdo')
    expect(clozeTarget(cerdo)?.target).toBe('cerdo')
    expect(cerdo.rio).toBeNull()
    expect(cerdo.esRioplatense).toBeNull()
    expect(JSON.stringify({ ...cerdo, aliases: [] })).not.toMatch(/chancho/i)
    expect(wordOfTheDayPool(real).map((w) => headword(w).text)).not.toContain('chancho')
  })
})

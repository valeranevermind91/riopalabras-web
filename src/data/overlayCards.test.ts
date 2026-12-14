import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseDictionary } from './dictionary'
import { effectiveExample, headword, headwordDecision, highlightTarget } from './headword'
import { findDuplicate } from './customWords'
import { lemmaOfForm } from './lemmaNote'
import { clozeTarget } from './practice'
import { headwordRegion, headwordRegister, relationFor, translationsFor } from './relation'
import { parseFallbackExamples, parseRioOverlay } from './rio'
import { searchWords } from './search'
import { buildWordList, NO_FILTERS } from './wordList'

// Overlay entries decided by hand after a teacher's review (an Argentine-Spanish teacher; her comments were leads, the evidence is named in each block).
// The cards are built with the app's own functions on the shipped data files, so these pins fail if an entry, its example or the fallback source drifts.

const json = (file: string) => JSON.parse(readFileSync(`public/${file}`, 'utf8'))
const words = parseDictionary(json('words_enriched.json'), parseRioOverlay(json('rio_overlay.json')), parseFallbackExamples(json('examples_fallback.json')))
const word = (esWord: string) => words.find((w) => w.esWord === esWord)!
const overlayEntry = (esWord: string) => (json('rio_overlay.json') as { es_word: string }[]).find((e) => e.es_word === esWord)

describe('conducir → manejar: the everyday verb for driving leads, conducir is the standard word', () => {
  // ASALE's DAMER: «manejar» "Conducir un vehículo" is labelled for 18 countries, Ar and Ur among them (so no country label here); «conducir» has only the
  // "dirigir una institución" sense (Bo, Ar, Ur) and nothing against the driving sense. SpanishDict: manejar "Regionalism used in Latin America. Does not include
  // Spain." The DLE lists Argentina and Uruguay for manejar "guiar un vehículo". conducir stays understood (licencia de conducir), hence less_common, not not_used.
  it('is a replacement with no country, neutral, and the standard word is still said', () => {
    expect(overlayEntry('conducir')).toMatchObject({ rio_type: 'replacement', rio_form: 'manejar', region: null, alt_form: null, register: 'neutral', std_usage: 'less_common' })
  })

  it('the card leads with manejar and shows conducir as the standard word', () => {
    const conducir = word('conducir')
    expect(headword(conducir)).toEqual({ text: 'manejar', form: 'rioplatense', secondary: 'conducir' })
    expect(headwordDecision(conducir)).toMatchObject({ switched: true, reason: 'overlay-example-has-form' })
    expect(relationFor(conducir)).toMatchObject({ type: 'replacement', standardWord: 'conducir', standardUsage: 'less_common' })
    expect(headwordRegion(conducir)).toBeNull()
    expect(headwordRegister(conducir)).toBeNull()
  })

  it('keeps driving as the first gloss, in both languages', () => {
    expect(translationsFor(word('conducir'))).toEqual({ en: 'to drive, to manage', ru: 'водить (машину), управлять' })
  })

  it('shows a voseo sentence that has the verb, highlighted, and Cloze asks for that form', () => {
    const conducir = word('conducir')
    const example = effectiveExample(conducir)
    expect(example.source).toBe('overlay')
    expect(example.sentence).toBe('¿Vos manejás de noche? A mí no me gusta, hay mucho tránsito.')
    expect(example.wordForm).toBe('manejás')
    const { sentence, range } = highlightTarget(conducir)
    expect(sentence.slice(range!.start, range!.end)).toBe('manejás')
    expect(clozeTarget(conducir)?.target).toBe('manejás')
    expect(example.sentence).not.toMatch(/conduc/i)
  })

  it('is a card of its own: manejar (rank 844) keeps its entry and its example', () => {
    const manejar = word('manejar')
    expect(manejar.rio).toBeNull()
    expect(headword(manejar).text).toBe('manejar')
    expect(effectiveExample(manejar).sentence).toBe('¿Vos sabés manejar bien en la ciudad?')
  })
})

describe('chico and pequeño: chico is standard Spanish, so neither card is a Rioplatense one', () => {
  // A user's word report (2026-12-14): the card presented chico as the Rioplatense variant of pequeño. It is not: chico is standard Spanish everywhere, both «small» and
  // «boy, guy». The overlay build rejects both former entries (chico → gurí, pequeño → chico), and chico is one card with both parts of speech.
  const chico = word('chico')
  const pequeno = word('pequeño')

  it('neither word has an overlay entry, a variant or a country', () => {
    for (const w of [chico, pequeno]) {
      expect(overlayEntry(w.esWord)).toBeUndefined()
      expect(w.rio).toBeNull()
      expect(w.esRioplatense).toBeNull()
      expect(headword(w)).toEqual({ text: w.esWord, form: 'standard', secondary: null })
      expect(relationFor(w)).toBeNull()
      expect(headwordRegion(w)).toBeNull()
      expect(lemmaOfForm(w, w.esWord)).toBeNull()
    }
  })

  it('chico is an adjective and a noun, and its example shows the first gloss, size', () => {
    expect(chico.pos).toBe('adj, n')
    expect(translationsFor(chico)).toEqual({ en: 'small; boy, guy', ru: 'маленький; мальчик, парень' })
    expect(effectiveExample(chico)).toMatchObject({ source: 'dictionary', sentence: 'Mirá, este apartamento es muy chico para cuatro personas.', wordForm: 'chico' })
    expect(clozeTarget(chico)?.target).toBe('chico')
  })

  it('the noun filter and the adjective filter of the Words list both find chico', () => {
    for (const pos of ['noun', 'adj'] as const) {
      const { rows } = buildWordList(words, { segment: 'all', query: 'chico', filters: { ...NO_FILTERS, pos } }, new Date())
      expect(rows.map((r) => r.word.esWord), pos).toContain('chico')
    }
  })

  it('pequeño leads its own card, with a sentence that has the word', () => {
    expect(translationsFor(pequeno)).toEqual({ en: 'small', ru: 'маленький' })
    const { sentence, range } = highlightTarget(pequeno)
    expect(sentence.slice(range!.start, range!.end)).toBe('pequeño')
    expect(clozeTarget(pequeno)?.target).toBe('pequeño')
  })

  it('search and adding a word find each by its own name, and chico no longer finds pequeño as its form', () => {
    expect(searchWords(words, 'chico', 8).filter((h) => h.word.esWord === 'pequeño')).toEqual([])
    for (const w of ['chico', 'pequeño']) expect(findDuplicate(words, w)).toMatchObject({ via: 'es_word', word: { esWord: w } })
  })
})

describe('adding a word that is a Rioplatense form: the entry that is that word opens, not the earlier-ranked card that leads with it', () => {
  // 11 overlay replacements lead with a form that is also a dictionary word of its own; typing it used to open the standard word's card (the first overlay match in rank order).
  const forms = ['acá', 'agarrar', 'capaz', 'estancia', 'lentes', 'lindo', 'manejar', 'mozo', 'ruta', 'torta', 'vos']

  it.each(forms)('%s opens its own card', (form) => {
    expect(findDuplicate(words, form)).toMatchObject({ via: 'es_word', word: { esWord: form } })
  })

  it('and the rule holds for every overlay replacement form that is a dictionary word, not only these 11', () => {
    const own = new Set(words.map((w) => w.esWord.toLowerCase()))
    const led = [...new Set(words.filter((w) => w.rio?.type === 'replacement' && own.has(w.rio.form.toLowerCase())).map((w) => w.rio!.form.toLowerCase()))]
    expect(led.length).toBeGreaterThan(30)
    for (const form of led) expect(findDuplicate(words, form), form).toMatchObject({ via: 'es_word' })
    for (const form of led) expect(findDuplicate(words, form)!.word.esWord.toLowerCase(), form).toBe(form)
  })

  it('a form that is nobody\'s own word still finds the card that leads with it', () => {
    expect(findDuplicate(words, 'gurí')).toMatchObject({ via: 'overlay', word: { esWord: 'crío' } })
    expect(findDuplicate(words, 'subte')).toMatchObject({ via: 'overlay', word: { esWord: 'metro' } })
  })
})

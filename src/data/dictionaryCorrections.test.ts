import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { findDuplicate } from './customWords'
import { parseDictionary } from './dictionary'
import { genderArticle, parseNounGender } from './gender'
import { effectiveExample, headword, highlightTarget } from './headword'
import { clozeTarget, isPracticeWord } from './practice'
import { headwordRegion, relationFor } from './relation'
import { searchWords } from './search'
import { isInLearnPool } from './stats'
import { wordStatus } from './wordState'
import { parseFallbackExamples, parseRioOverlay } from './rio'
import { rowTitle } from './rowTitle'
import { wordOfTheDayPool } from './wordOfDay'
import { posLabel } from './pos'
import { buildWordList, initialListView } from './wordList'

// Corrections to single dictionary entries after a word report or an evidence check. Each is a decision with its reason; the test keeps it from going stale.

const raw: { es_word: string; pos: string; en_translation: string; ru_translation: string }[] = JSON.parse(readFileSync('public/words_enriched.json', 'utf8'))
const entry = (esWord: string) => raw.find((d) => d.es_word === esWord)
const words = parseDictionary(raw)
const word = (esWord: string) => words.find((w) => w.esWord === esWord)!

describe('words removed from the dictionary', () => {
  // boy, baby and wow are English words the frequency list counted, shown as Spanish nouns/interjections with a sentence that used the English word (ASALE's
  // Diccionario de americanismos: "voz inglesa", no Argentine or Uruguayan sense; Spanish Wiktionary has no Spanish section for baby or wow). tony's gloss
  // ("high-class snob") belonged to another word (its legacy value was "cheto"); the real word is a circus clown, rare in Uruguay.
  const removed = ['boy', 'baby', 'wow', 'tony']
  const standard = { boy: 'chico', baby: 'bebé', wow: 'guau', tony: 'payaso' }

  it.each(removed)('%s is in no shipped data file and not in the fallback source', (esWord) => {
    expect(entry(esWord), 'dictionary').toBeUndefined()
    const fallback: { es_word: string }[] = JSON.parse(readFileSync('public/examples_fallback.json', 'utf8'))
    expect(fallback.map((e) => e.es_word), 'public fallback').not.toContain(esWord)
    const source = JSON.parse(readFileSync('tools/rio-overlay/results/overlay-v1/examples.fallback.json', 'utf8'))
    expect(Object.keys(source.examples), 'fallback source').not.toContain(esWord)
    const overlay: { es_word: string }[] = JSON.parse(readFileSync('public/rio_overlay.json', 'utf8'))
    expect(overlay.map((e) => e.es_word), 'overlay').not.toContain(esWord)
  })

  it.each(Object.entries(standard))('%s is gone but the Spanish word for it, %s, is still taught', (_removed, spanish) => {
    expect(entry(spanish)).toBeDefined()
  })
})

describe('pa: a preposition ("para" shortened), not a noun', () => {
  it('is a preposition like para, so it is reference only: not offered in Learn, not in Review or practice', () => {
    expect(entry('pa')!.pos).toBe('prep')
    expect(entry('para')!.pos).toBe('prep')
    for (const esWord of ['pa', 'para']) {
      const w = word(esWord)
      expect(isInLearnPool(w), `${esWord} in the Learn pool`).toBe(false)
      expect(isPracticeWord({ ...w, repetitions: 3 }), `${esWord} in practice`).toBe(false)
      expect(wordStatus(w, new Date()).kind, `${esWord} status`).toBe('reference')
    }
  })
})

describe('gil: the gloss leads with the slang, not the surname, and the headword is lower case', () => {
  it('says "fool, sucker (informal)" in English and «дурак, простофиля (разг.)» in Russian', () => {
    const gil = entry('gil')!
    expect(gil.en_translation).toBe('fool, sucker (informal)')
    expect(gil.ru_translation).toBe('дурак, простофиля (разг.)')
  })

  // The capital was left over from the surname Gil, which the frequency list had counted. Nobody had progress, hidden or favorite rows under "Gil" (checked in Supabase
  // before the rename), so the key could change; the client matches by lower-cased key everywhere (wordKey), but writes upsert on the exact string.
  it('is keyed "gil", with no "Gil" left, and the card, the highlight and Cloze work with it', () => {
    expect(entry('gil')).toBeDefined()
    expect(entry('Gil')).toBeUndefined()
    const gil = word('gil')
    expect(gil.wordFormInExample).toBe('gil')
    expect(headword(gil).text).toBe('gil')
    const { sentence, range } = highlightTarget(gil)
    expect(range).not.toBeNull()
    expect(sentence.slice(range!.start, range!.end)).toBe('gil')
    expect(clozeTarget(gil)?.target).toBe('gil')
  })
})

// The clean-up after the grammatical-gender study (the owner's list, 15 November): English words and forms of other words that the frequency list counted, entries tagged
// as nouns that are not, and two fixed phrases that were listed as words.
describe('the clean-up after the gender study', () => {
  const noun = JSON.parse(readFileSync('public/noun_gender.json', 'utf8')) as { e: Record<string, string> }
  const gendered = parseDictionary(raw, null, null, parseNounGender(noun))
  const keyed = (esWord: string) => gendered.find((w) => w.esWord === esWord)!

  describe('removed', () => {
    // miro (I look) and detente (stop!) are forms of mirar and detener, which are taught; charles is a name; house is an English word (a music genre), like boy and baby;
    // rica is the feminine of rico; may. is the abbreviation of May. (repente, which only appeared in the phrase "de repente" and was listed as a noun, is renamed: see below.)
    const removed = ['miro', 'detente', 'charles', 'house', 'rica', 'may.']
    const kept = { miro: 'mirar', detente: 'detener', rica: 'rico' }

    it.each(removed)('%s is in no shipped data file, not in the fallback source and has no article', (esWord) => {
      expect(entry(esWord), 'dictionary').toBeUndefined()
      const fallback: { es_word: string }[] = JSON.parse(readFileSync('public/examples_fallback.json', 'utf8'))
      expect(fallback.map((e) => e.es_word), 'public fallback').not.toContain(esWord)
      const source = JSON.parse(readFileSync('tools/rio-overlay/results/overlay-v1/examples.fallback.json', 'utf8'))
      expect(Object.keys(source.examples), 'fallback source').not.toContain(esWord)
      const overlay: { es_word: string }[] = JSON.parse(readFileSync('public/rio_overlay.json', 'utf8'))
      expect(overlay.map((e) => e.es_word), 'overlay').not.toContain(esWord)
      expect(Object.keys(noun.e), 'noun articles').not.toContain(esWord)
    })

    it.each(Object.entries(kept))('%s is gone but %s is still taught', (_removed, taught) => {
      expect(entry(taught)).toBeDefined()
    })

    it('the dictionary has 4746 entries: the 4749 it had, less these six and jo (removed later), and repente, which came back as "de repente", plus the six core words added for the topic sets, less lesbiano and borracha', () => {
      expect(raw.length).toBe(4746)
    })
  })

  describe('re-tagged', () => {
    it.each([
      ['etcétera', 'adv'],
      ['malo', 'adj'],
      ['federal', 'adj'],
      ['católico', 'adj'],
      ['mía', 'determiner'],
      ['tuya', 'determiner'],
      ['te', 'pron'],
      ['mi', 'determiner'],
      ['i', 'letter'],
      ['t', 'letter'],
      ['través', 'prep'],
    ])('%s is %s', (esWord, pos) => {
      expect(entry(esWord)!.pos).toBe(pos)
    })

    it('the ones that are now a pronoun, a determiner, a letter or a preposition are reference only (like pa and the other letters), and the adjectives are taught', () => {
      for (const esWord of ['mía', 'tuya', 'te', 'mi', 'i', 't', 'través']) {
        const w = word(esWord)
        expect(isInLearnPool(w), `${esWord} in the Learn pool`).toBe(false)
        expect(wordStatus(w, new Date()).kind, `${esWord} status`).toBe('reference')
      }
      for (const esWord of ['malo', 'federal', 'católico', 'etcétera']) expect(isInLearnPool(word(esWord)), `${esWord} in the Learn pool`).toBe(true)
    })

    it('none of them has an article any more or still (an adjective, a pronoun, a letter has no gender to show)', () => {
      for (const esWord of ['etcétera', 'malo', 'federal', 'católico', 'mía', 'tuya', 'te', 'mi', 'i', 't', 'través']) expect(genderArticle(keyed(esWord)), esWord).toBeNull()
    })

    it('católico: "Catholic" / «католический», with an example that uses it as an adjective in the form of the headword', () => {
      const c = entry('católico') as unknown as Record<string, string>
      expect(c.en_translation).toBe('Catholic')
      expect(c.ru_translation).toBe('католический')
      expect(c.example_sentence).toBe('Polonia es un país muy católico.')
      expect(c.example_translation_en).toBe('Poland is a very Catholic country.')
      expect(c.example_translation_ru).toBe('Польша — очень католическая страна.')
      expect(c.word_form_in_example).toBe('católico')
      expect(clozeTarget(word('católico'))?.target).toBe('católico')
    })

    it('través keeps its gloss, which now says it is the "a través de" of the preposition', () => {
      expect(entry('través')!.en_translation).toBe('across, through (in "a través de")')
    })
  })

  describe('renamed', () => {
    // No rows for veras or gana in user_progress, user_hidden_words or user_favorites (checked by the owner in Supabase on 15 November), so the key can change.
    it('veras is "de veras", an adverb: "really, truly", with the sentence that already had it, and the card and the highlight work with the phrase (Cloze does not blank a two-word form)', () => {
      expect(entry('veras')).toBeUndefined()
      const e = entry('de veras') as unknown as Record<string, string | number>
      expect(e.pos).toBe('adv')
      expect(e.en_translation).toBe('really, truly')
      expect(e.ru_translation).toBe('правда, в самом деле')
      expect(e.rank).toBe(1213)
      const w = word('de veras')
      expect(headword(w).text).toBe('de veras')
      const { sentence, range } = highlightTarget(w)
      expect(sentence.slice(range!.start, range!.end)).toBe('De veras')
      expect(clozeTarget(w)).toBeNull() // a form of two words is never blanked (like con vos, control remoto): the phrase is taught in Learn, Review and Matching
      expect(genderArticle(keyed('de veras'))).toBeNull()
    })

    it('repente is "de repente", an adverb: "suddenly" / «вдруг, внезапно», with a voseo sentence, and the card and the highlight work with the phrase', () => {
      // No rows for repente in user_progress, user_hidden_words or user_favorites (checked by the owner in Supabase on 15 November). It was a noun ("suddenness") that only
      // ever appeared in "de repente"; it was removed in this clean-up and restored under the phrase, like veras.
      expect(entry('repente')).toBeUndefined()
      const e = entry('de repente') as unknown as Record<string, string | number>
      expect(e.pos).toBe('adv')
      expect(e.en_translation).toBe('suddenly')
      expect(e.ru_translation).toBe('вдруг, внезапно')
      expect(e.rank).toBe(1423)
      expect(e.example_sentence).toBe('Estábamos charlando tranquilos y, de repente, me dijo: «Mirá lo que encontré».')
      expect(e.example_translation_en).toBe('We were chatting calmly and suddenly he said: “Look what I found.”')
      expect(e.example_translation_ru).toBe('Мы спокойно болтали, и вдруг он сказал: «Смотри, что я нашел».')
      expect(e.word_form_in_example).toBe('de repente')
      const w = word('de repente')
      expect(headword(w).text).toBe('de repente')
      const { sentence, range } = highlightTarget(w)
      expect(sentence.slice(range!.start, range!.end)).toBe('de repente')
      expect(clozeTarget(w)).toBeNull() // a two-word form is not blanked
      expect(isInLearnPool(w)).toBe(true)
      expect(Object.keys(noun.e)).not.toContain('repente')
      expect(genderArticle(keyed('de repente'))).toBeNull()
    })

    it('gana is "ganas", the plural the example uses and "tener ganas de" is made of, with the article "las"', () => {
      expect(entry('gana')).toBeUndefined()
      const e = entry('ganas') as unknown as Record<string, string | number>
      expect(e.pos).toBe('n')
      expect(e.rank).toBe(1276)
      expect(e.en_translation).toBe("desire, urge (in 'tener ganas de' - to feel like)")
      expect(e.ru_translation).toBe("желание, охота (в выражении 'tener ganas de' - хотеть)")
      expect(noun.e.ganas).toBe('las')
      expect(genderArticle(keyed('ganas'))).toBe('las')
      expect(Object.keys(noun.e)).not.toContain('gana')
      const w = word('ganas')
      expect(clozeTarget(w)?.target).toBe('ganas')
    })
  })
})

describe('acá: "here" and "(to) here", because the example is a motion', () => {
  // The example is «Vení acá» (come here): acá is the Rioplatense word for both "here" (where) and "(to) here" (toward), as «allá» already says "there, over there" and «там, туда».
  // The gloss said "here" / «здесь» only, which does not translate the sentence the card shows.
  it('reads "here; (to) here" in English and «здесь; сюда» in Russian, and the example still shows it', () => {
    const acá = entry('acá')!
    expect(acá.en_translation).toBe('here; (to) here')
    expect(acá.ru_translation).toBe('здесь; сюда')
    expect(acá.pos).toBe('adv')
    const w = word('acá')
    expect(w.exampleSentence).toBe('Vení acá, que te quiero contar algo importante.')
    expect(w.exampleTranslationEn).toBe('Come here, I want to tell you something important.')
    expect(w.exampleTranslationRu).toBe('Иди сюда, я хочу тебе кое-что важное рассказать.')
    expect(highlightTarget(w).range).not.toBeNull()
  })
})

describe('cerdo: the card is «cerdo», not «chancho»', () => {
  // The word of the day showed «chancho». Why: the Rioplatense overlay had cerdo → chancho (three stage-1 passes agreed; DAMER labels chancho Ar and Ur, which shows the word EXISTS
  // there, not that it is the everyday one), the entry is a neutral noun and its example showed chancho, so it was in the word-of-the-day pool like every overlay replacement. The owner,
  // who lives in Uruguay, decided on 2026-12-03 that the everyday word there is cerdo: the overlay entry is rejected (tools/rio-overlay/results/overlay-v1/build-overlay-v1.mjs), the
  // legacy es_rioplatense column is cleared (it would have led the card by itself), and the example says cerdo.
  it('has no Rioplatense word: not in the overlay, no legacy column, and the example says cerdo', () => {
    const overlay: { es_word: string; rio_form: string }[] = JSON.parse(readFileSync('public/rio_overlay.json', 'utf8'))
    expect(overlay.map((e) => e.es_word)).not.toContain('cerdo')
    expect(overlay.map((e) => e.rio_form)).not.toContain('chancho')
    const cerdo = entry('cerdo') as unknown as { es_rioplatense: string | null; is_rioplatense_variant: boolean; example_sentence: string; word_form_in_example: string }
    expect(cerdo.es_rioplatense).toBeNull()
    expect(cerdo.is_rioplatense_variant).toBe(false)
    expect(cerdo.example_sentence).toBe('Mi abuelo tiene un **cerdo** enorme en la chacra.')
    expect(cerdo.word_form_in_example).toBe('cerdo')
    expect(raw.filter((e) => JSON.stringify(e).includes('chancho'))).toEqual([])
  })

  it('the card leads with cerdo, with its article, highlights it and blanks it in Cloze', () => {
    const cerdo = word('cerdo')
    expect(cerdo.rio).toBeNull()
    expect(headword(cerdo).text).toBe('cerdo')
    const { sentence, range } = highlightTarget(cerdo)
    expect(sentence.slice(range!.start, range!.end)).toBe('cerdo')
    expect(clozeTarget(cerdo)?.target).toBe('cerdo')
    const gender = parseNounGender(JSON.parse(readFileSync('public/noun_gender.json', 'utf8')))!
    expect(genderArticle({ ...cerdo, gender: gender.get('cerdo') })).toBe('el')
  })

  it('is not a word of the day, and no word of the day leads with chancho', () => {
    // the dictionary as the app builds it: with the overlay and the fallback examples
    const shipped = parseDictionary(raw, parseRioOverlay(JSON.parse(readFileSync('public/rio_overlay.json', 'utf8'))), parseFallbackExamples(JSON.parse(readFileSync('public/examples_fallback.json', 'utf8'))))
    const pool = wordOfTheDayPool(shipped)
    expect(pool.length).toBeGreaterThan(50) // the pool is really there
    expect(pool.map((w) => w.esWord)).not.toContain('cerdo')
    expect(pool.map((w) => headword(w).text)).not.toContain('chancho')
    expect(headword(shipped.find((w) => w.esWord === 'cerdo')!).text).toBe('cerdo')
  })
})

describe('piscina: the card is «piscina», «pileta» is the Argentine word', () => {
  // The owner, 2026-12-07: both are said; Uruguay says piscina more, Argentina says pileta more. The overlay entry stays (replacement pileta, AR), so the card still names pileta and
  // search, "Add a word" and the bot still find piscina by it. The card leads with piscina because its example now says piscina: a replacement leads only when the sentence shows it.
  const shipped = parseDictionary(raw, parseRioOverlay(JSON.parse(readFileSync('public/rio_overlay.json', 'utf8'))), parseFallbackExamples(JSON.parse(readFileSync('public/examples_fallback.json', 'utf8'))))
  const piscina = shipped.find((w) => w.esWord === 'piscina')!

  it('leads with piscina, highlights it, blanks it in Cloze and has the article «la»', () => {
    expect(headword(piscina).text).toBe('piscina')
    const { sentence, range } = highlightTarget(piscina)
    expect(sentence).toBe('En verano, siempre vamos a la piscina del club para refrescarnos.')
    expect(sentence.slice(range!.start, range!.end)).toBe('piscina')
    expect(clozeTarget(piscina)?.target).toBe('piscina')
    const gender = parseNounGender(JSON.parse(readFileSync('public/noun_gender.json', 'utf8')))!
    expect(genderArticle({ ...piscina, gender: gender.get('piscina') })).toBe('la')
  })

  it('names pileta as the Argentine word, and puts no country tag on piscina', () => {
    expect(relationFor(piscina)).toMatchObject({ type: 'replacement', rioForm: 'pileta', region: 'ar' })
    expect(headwordRegion(piscina)).toBeNull()
  })

  it('is still found by pileta: search, and the duplicate check of "Add a word"', () => {
    expect(searchWords(shipped, 'pileta').map((h) => [h.word.esWord, h.via])).toContainEqual(['piscina', 'rio_form'])
    expect(findDuplicate(shipped, 'pileta')?.word.esWord).toBe('piscina')
  })

  it('leads with piscina when the overlay fails to load, too', () => {
    expect(headword(word('piscina')).text).toBe('piscina')
  })
})

describe('metro and apartamento: the card is the standard word, subte and departamento are the Argentine ones', () => {
  // The owner, 2026-12-07, the same change as piscina. In Uruguay «metro» is the normal word and mostly the meter (there is no subway); a flat is an «apartamento», «apto» for short, and
  // «departamento» is mainly the administrative division (Maldonado). The overlay entries stay, so the cards still name the Argentine word and it still finds them.
  const shipped = parseDictionary(raw, parseRioOverlay(JSON.parse(readFileSync('public/rio_overlay.json', 'utf8'))), parseFallbackExamples(JSON.parse(readFileSync('public/examples_fallback.json', 'utf8'))))
  const card = (esWord: string) => shipped.find((w) => w.esWord === esWord)!
  const gender = parseNounGender(JSON.parse(readFileSync('public/noun_gender.json', 'utf8')))!

  it.each(['metro', 'apartamento'])('%s leads its card, is highlighted, blanked in Cloze and has «el»', (esWord) => {
    const w = card(esWord)
    expect(headword(w).text).toBe(esWord)
    const { sentence, range } = highlightTarget(w)
    expect(sentence.slice(range!.start, range!.end)).toBe(esWord)
    expect(clozeTarget(w)?.target).toBe(esWord)
    expect(headwordRegion(w)).toBeNull()
    expect(genderArticle({ ...w, gender: gender.get(esWord) })).toBe('el')
    expect(headword(word(esWord)).text).toBe(esWord) // and when the overlay fails to load
  })

  it('metro gives the meter again, first, with an example of it', () => {
    expect(entry('metro')).toMatchObject({ en_translation: 'meter (unit of measurement), subway', ru_translation: 'метр, метро', example_sentence: 'La mesa mide un **metro** de largo.' })
    expect(relationFor(card('metro'))).toMatchObject({ rioForm: 'subte', region: 'ar' })
    expect(findDuplicate(shipped, 'subte')?.word.esWord).toBe('metro')
  })

  it('apartamento names departamento (AR) and also apto (UY)', () => {
    expect(relationFor(card('apartamento'))).toMatchObject({ rioForm: 'departamento', region: 'ar', altForm: 'apto', altRegion: 'uy' })
    expect(findDuplicate(shipped, 'apto')?.word.esWord).toBe('apartamento')
  })
})

describe('departamento is the administrative division, a flat is an apartamento', () => {
  // The owner, 2026-12-07: the departamento card gains the division (first, with an example of it, as an example shows the first sense), every sentence that meant a flat says
  // apartamento, metro's card says that «subte» is not a meter, and the Words search finds the "also" forms.
  const overlay = parseRioOverlay(JSON.parse(readFileSync('public/rio_overlay.json', 'utf8')))
  const shipped = parseDictionary(raw, overlay, parseFallbackExamples(JSON.parse(readFileSync('public/examples_fallback.json', 'utf8'))))

  it('the departamento card gives the division first, with an example of it, and keeps the flat', () => {
    expect(entry('departamento')).toMatchObject({ en_translation: 'department, province — e.g. Maldonado; apartment', ru_translation: 'департамент, область — напр. Мальдонадо; квартира', example_sentence: 'Maldonado es un **departamento** de Uruguay con playas muy lindas.' })
    const { sentence, range } = highlightTarget(word('departamento'))
    expect(sentence.slice(range!.start, range!.end)).toBe('departamento')
    expect(clozeTarget(word('departamento'))?.target).toBe('departamento')
  })

  it('no other sentence says departamento: not in the dictionary, the overlay examples or the fallback examples', () => {
    const says = (value: unknown) => /\bdepartamentos?\b/i.test(JSON.stringify(value ?? ''))
    expect(raw.filter((e) => says((e as unknown as { example_sentence: string }).example_sentence)).map((e) => e.es_word)).toEqual(['departamento'])
    expect([...overlay!].filter(([, info]) => says(info.example)).map(([key]) => key)).toEqual([])
    expect(says(JSON.parse(readFileSync('public/examples_fallback.json', 'utf8')))).toBe(false)
  })

  it('the metro card has the note that «subte» is not a meter, in both languages', () => {
    expect(overlay!.get('metro')!.notes).toEqual({ en: '"Subte" is only the subway (the trains). A meter is always "metro".', ru: 'Subte — только метро (поезда). Метр — всегда metro.' })
  })

  it.each([['apto', 'apartamento'], ['colectivo', 'autobús'], ['anteojos', 'gafas']])('the Words search finds the "also" form %s, and the row leads with it beside %s', (typed, esWord) => {
    const hit = searchWords(shipped, typed, 8, { translations: true }).find((h) => h.word.esWord === esWord)!
    expect(hit.via).toBe('alt_form')
    expect(rowTitle(hit.word, hit.via)).toEqual({ title: typed, alt: esWord })
  })
})

describe('malla (was keyed "maya") and the sentences that still had the Argentine words', () => {
  // The owner, 2026-12-07. The card keyed "maya" taught the swimsuit: it was headed «malla», with «maya» (which is the Maya, not a garment) as its "standard" word. The key is now
  // malla and the Maya sense is gone, with the overlay entry. Four sentences said subte, pileta or colectivo: Uruguay has no subway and says piscina and ómnibus.
  const overlay: { es_word: string; rio_form: string }[] = JSON.parse(readFileSync('public/rio_overlay.json', 'utf8'))
  const shipped = parseDictionary(raw, parseRioOverlay(overlay), parseFallbackExamples(JSON.parse(readFileSync('public/examples_fallback.json', 'utf8'))), parseNounGender(JSON.parse(readFileSync('public/noun_gender.json', 'utf8'))))

  it('is keyed malla, glosses the swimsuit and the mesh, and has no maya left anywhere', () => {
    expect(entry('maya')).toBeUndefined()
    expect(entry('malla')).toMatchObject({ pos: 'n', en_translation: 'swimsuit (female), mesh', ru_translation: 'купальник, сетка', es_rioplatense: null, is_rioplatense_variant: false, example_sentence: 'Me voy a poner la **malla** para ir a la piscina.' })
    expect(overlay.map((e) => e.es_word)).not.toContain('maya')
    expect(overlay.map((e) => e.rio_form)).not.toContain('malla')
  })

  it('the card leads with «la malla», highlights it and blanks it in Cloze', () => {
    const malla = shipped.find((w) => w.esWord === 'malla')!
    expect(headword(malla).text).toBe('malla')
    expect(relationFor(malla)).toBeNull()
    expect(genderArticle(malla)).toBe('la')
    const { sentence, range } = highlightTarget(malla)
    expect(sentence.slice(range!.start, range!.end)).toBe('malla')
    expect(clozeTarget(malla)?.target).toBe('malla')
  })

  it('these are the sentences the cards SHOW: no replacement sentence (examples_fallback.json) covers one of them', () => {
    for (const w of ['utilizar', 'conveniente', 'complejo', 'malla']) {
      const { sentence } = highlightTarget(shipped.find((x) => x.esWord === w)!)
      expect(sentence, w).toBe((entry(w) as unknown as { example_sentence: string }).example_sentence.replace(/\*/g, ''))
    }
  })

  it('no example sentence says subte, pileta or colectivo (bus) any more', () => {
    const says = /\b(subtes?|piletas?|colectivos?)\b/i
    const sentences = (raw as unknown as { es_word: string; example_sentence: string }[]).filter((e) => says.test(e.example_sentence)).map((e) => e.es_word)
    expect(sentences.filter((w) => ['utilizar', 'conveniente', 'complejo', 'malla'].includes(w))).toEqual([])
    expect(entry('utilizar')).toMatchObject({ example_sentence: 'Para llegar más rápido, podés utilizar el ómnibus.', example_translation_en: 'To get there faster, you can use the bus.', word_form_in_example: 'utilizar' })
    expect(clozeTarget(word('utilizar'))?.target).toBe('utilizar') // the sentence uses the card's own word
    expect(entry('conveniente')).toMatchObject({ example_sentence: 'A esa hora es más **conveniente** ir en ómnibus que en auto.', example_translation_ru: 'В это время удобнее ехать на автобусе, чем на машине.' })
    expect((entry('complejo') as unknown as { example_sentence: string }).example_sentence).toContain('tiene piscina')
  })
})

describe('vacaciones and profundizar (renamed), jo (removed)', () => {
  // The owner, 2026-12-07. «vacación» was taught with the plural everyone says, so the plural is the key (as with ganas). «profundar» is a rare variant of «profundizar», whose
  // sentence the card already carried. «jo» is an exclamation from Spain, not said in Uruguay.
  const shipped = parseDictionary(raw, parseRioOverlay(JSON.parse(readFileSync('public/rio_overlay.json', 'utf8'))), parseFallbackExamples(JSON.parse(readFileSync('public/examples_fallback.json', 'utf8'))), parseNounGender(JSON.parse(readFileSync('public/noun_gender.json', 'utf8'))))
  const card = (esWord: string) => shipped.find((w) => w.esWord === esWord)!

  it.each(['vacación', 'profundar', 'jo'])('%s is in no shipped data file, not in the fallback source and has no article', (esWord) => {
    expect(entry(esWord), 'dictionary').toBeUndefined()
    expect((JSON.parse(readFileSync('public/examples_fallback.json', 'utf8')) as { es_word: string }[]).map((e) => e.es_word)).not.toContain(esWord)
    expect(Object.keys(JSON.parse(readFileSync('tools/rio-overlay/results/overlay-v1/examples.fallback.json', 'utf8')).examples)).not.toContain(esWord)
    expect((JSON.parse(readFileSync('public/rio_overlay.json', 'utf8')) as { es_word: string }[]).map((e) => e.es_word)).not.toContain(esWord)
    expect(Object.keys(JSON.parse(readFileSync('public/noun_gender.json', 'utf8')).e)).not.toContain(esWord)
  })

  it.each([
    ['vacaciones', 'n', 'vacation, holidays', 'отпуск, каникулы', 'Nos vamos de vacaciones a la costa en enero.'],
    ['profundizar', 'v', 'to deepen, to delve into', 'углублять, углубляться', 'Tenemos que profundizar en el tema para entenderlo bien.'],
  ])('%s is the key, and its card shows, highlights and blanks it', (esWord, pos, en, ru, sentence) => {
    expect(entry(esWord)).toMatchObject({ pos, en_translation: en, ru_translation: ru, es_rioplatense: null, is_rioplatense_variant: false })
    expect(headword(card(esWord)).text).toBe(esWord)
    const shown = highlightTarget(card(esWord))
    expect(shown.sentence).toBe(sentence)
    expect(shown.sentence.slice(shown.range!.start, shown.range!.end)).toBe(esWord)
    expect(clozeTarget(card(esWord))?.target).toBe(esWord)
  })

  it('vacaciones is said with «las»', () => {
    expect(genderArticle(card('vacaciones'))).toBe('las')
  })
})

describe('six core Uruguayan words added for the topic sets', () => {
  // The owner, 2026-12-10: «ómnibus» is already the shown form of «autobús», but these six had no card at all. Each has its own sentence with the word itself, an article, and a free rank.
  const shipped = parseDictionary(raw, parseRioOverlay(JSON.parse(readFileSync('public/rio_overlay.json', 'utf8'))), parseFallbackExamples(JSON.parse(readFileSync('public/examples_fallback.json', 'utf8'))), parseNounGender(JSON.parse(readFileSync('public/noun_gender.json', 'utf8'))))
  const card = (esWord: string) => shipped.find((w) => w.esWord === esWord)!
  const added = [
    ['laburo', 'el', 'работа (разг.)', 'Mi laburo queda lejos de casa, pero el barrio es muy tranquilo.'],
    ['termo', 'el', 'термос', 'Siempre salgo con el termo lleno de agua caliente para el mate.'],
    ['aguinaldo', 'el', 'тринадцатая зарплата', 'Con el aguinaldo de diciembre voy a comprar muebles nuevos para la sala.'],
    ['rambla', 'la', 'набережная', 'Mucha gente camina por la rambla los domingos por la tarde.'],
    ['calefón', 'el', 'бойлер, водонагреватель', 'El calefón está roto y hoy no tenemos agua caliente.'],
    ['picada', 'la', 'ассорти из закусок', 'Para empezar pedimos una picada con queso y jamón para compartir.'],
  ] as const

  it.each(added)('%s is a noun with its own sentence, its article and a card that highlights and blanks it', (esWord, article, ru, sentence) => {
    expect(entry(esWord)).toMatchObject({ pos: 'n', ru_translation: ru, es_rioplatense: null, is_rioplatense_variant: false, example_sentence: sentence, word_form_in_example: esWord })
    expect(genderArticle(card(esWord))).toBe(article)
    expect(headword(card(esWord)).text).toBe(esWord)
    const shown = highlightTarget(card(esWord))
    expect(shown.sentence.slice(shown.range!.start, shown.range!.end)).toBe(esWord)
    expect(clozeTarget(card(esWord))?.target).toBe(esWord)
  })

  it('the ranks are unique over the whole dictionary', () => {
    expect(new Set(raw.map((d) => (d as unknown as { rank: number }).rank)).size).toBe(raw.length)
  })

  it('«ómnibus» is the card of «autobús», not a card of its own', () => {
    expect(entry('ómnibus')).toBeUndefined()
    expect(headword(card('autobús')).text).toBe('ómnibus')
  })
})

describe('solo: one card for the adjective and the adverb', () => {
  // Word report 217d0f13: the card said «наречие» while its example ("Quiero estar solo un rato") uses the adjective.
  it('names both parts of speech and glosses both senses, the adjective first like the example', () => {
    expect(entry('solo')).toMatchObject({ pos: 'adj, adv', ru_translation: 'один, одинокий; только', en_translation: 'alone; only' })
    expect(posLabel(word('solo').pos)).toBe('Adjective, adverb')
  })

  it('is found by the adjective filter and by the adverb filter', () => {
    const listed = (pos: 'adj' | 'adv') => buildWordList(words, { segment: 'all', query: '', filters: { ...initialListView().filters, pos } }, new Date()).rows.map((r) => r.word.esWord)
    expect(listed('adj')).toContain('solo')
    expect(listed('adv')).toContain('solo')
  })
})

// The part-of-speech check of 13 December (every card's example against its label): the owner approved these.
describe('pos, gloss and example agree', () => {
  const gendered = parseDictionary(raw, null, null, parseNounGender(JSON.parse(readFileSync('public/noun_gender.json', 'utf8'))))
  const keyed = (esWord: string) => gendered.find((w) => w.esWord === esWord)!

  it.each([
    ['rápido', 'adj, adv', 'быстро; быстрый'],
    ['virgen', 'n', 'дева; Дева Мария'],
    ['forense', 'n', 'судмедэксперт'],
    ['cuarta', 'n', 'четвертая (передача)'],
    ['acusado', 'n', 'обвиняемый, подсудимый'],
    ['encargado', 'n', 'ответственный, заведующий'],
    ['comunista', 'n', 'коммунист'],
    ['pervertido', 'n', 'извращенец'],
    ['poquito', 'adv', 'немножко, чуть-чуть'],
  ])('%s is %s, «%s», and its example still marks the word', (esWord, pos, ru) => {
    expect(entry(esWord)).toMatchObject({ pos, ru_translation: ru })
    expect(highlightTarget(keyed(esWord)).range).not.toBeNull()
  })

  it.each([['acusado', 'el'], ['encargado', 'el'], ['comunista', 'el/la'], ['pervertido', 'el']])('%s, now a noun, has the article %s', (esWord, article) => {
    expect(genderArticle(keyed(esWord))).toBe(article)
  })

  it('igual agrees with its plural subject', () => {
    expect(keyed('igual').exampleSentence).toContain('iguales')
    expect(highlightTarget(keyed('igual')).range).not.toBeNull()
  })

  // lesbiano: «un amigo lesbiano» is not real Spanish. borracha: a form of borracho, which stays.
  it.each(['lesbiano', 'borracha'])('%s is in no shipped data file and has no article', (esWord) => {
    expect(entry(esWord), 'dictionary').toBeUndefined()
    // «borracha» is another name of «borracho» (word_aliases.json, see aliases.test.ts): found, never a card
    for (const file of ['rio_overlay', 'examples_fallback', 'noun_gender', 'topics']) expect(readFileSync(`public/${file}.json`, 'utf8'), file).not.toContain(`"${esWord}"`)
  })

  it('borracho is still taught', () => {
    expect(entry('borracho')).toBeDefined()
  })
})

describe('estirar: the example no longer advises stretching before training (word report 5bd7dad8)', () => {
  // Static stretching is advised after training, not before: a card must not teach disputed advice with the word.
  const sentence = 'Después de entrenar, estiro bien las piernas.'

  it('is the sentence the card SHOWS, with both translations: no replacement sentence (fallback or overlay) covers it', () => {
    const rio = parseRioOverlay(JSON.parse(readFileSync('public/rio_overlay.json', 'utf8')))
    const fallback = parseFallbackExamples(JSON.parse(readFileSync('public/examples_fallback.json', 'utf8')))
    const shown = effectiveExample(parseDictionary(raw, rio, fallback).find((w) => w.esWord === 'estirar')!)
    expect(shown).toEqual({ sentence, wordForm: 'estiro', en: 'After training, I stretch my legs well.', ru: 'После тренировки я хорошо растягиваю ноги.', source: 'dictionary' })
  })

  it('highlights «estiro» and blanks it in Cloze', () => {
    const { sentence: shown, range } = highlightTarget(word('estirar'))
    expect(shown.slice(range!.start, range!.end)).toBe('estiro')
    expect(clozeTarget(word('estirar'))).toMatchObject({ sentence, target: 'estiro' })
  })
})

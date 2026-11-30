import { describe, expect, it } from 'vitest'
import { makeWord } from '../testing/makeWord'
import { MAX_WORD_LENGTH, blankValues, checkSave, checkSpanish, findDuplicate, ownWordFromQuery, rowFromValues, valuesOf, type WordValues } from './customWords'
import { clozeTarget } from './practice'
import { genderArticle } from './gender'
import { highlightTarget } from './headword'
import { MAX_PHRASE_WORDS, PHRASE_POS, isPhrase, isPhrasePos, phraseKey, tidyPhrase } from './phrases'
import { posLabel, showPosBadge } from './pos'
import { searchWords } from './search'
import { transcriptionFor } from './wordTranscription'
import { transcribe, transcriptionText } from './transcription'
import { customWordFromRow, isReviewablePos } from './words'
import type { Word } from './types'

// Phrases in "your own words": a phrase is a custom word with a space in it. Nothing about it is stored beyond es_word and a pos of phrase, expression or idiom (user_words has
// no check on pos), so everything here is derived from the text and that one code.

describe('what a phrase is', () => {
  it('a typed value with a space inside once trimmed (any whitespace, a non-breaking space too)', () => {
    for (const yes of ['papel higiénico', ' sacar turno ', '¿Cuánto sale?', 'ni en pedo', 'a\tb']) expect(isPhrase(yes), yes).toBe(true)
    for (const no of ['casa', ' casa ', '', '   ', '¿a?', 'a-b']) expect(isPhrase(no), no).toBe(false)
  })

  it('the three codes are phrase, expression and idiom, and nothing else is one', () => {
    expect(PHRASE_POS).toEqual(['phrase', 'expression', 'idiom'])
    for (const yes of ['phrase', 'expression', 'idiom']) expect(isPhrasePos(yes)).toBe(true)
    for (const no of ['v', 'n', 'custom', 'Phrase', '', null, undefined]) expect(isPhrasePos(no)).toBe(false)
  })

  it('tidy: trimmed, every run of whitespace one plain space; a word is only trimmed', () => {
    expect(tidyPhrase('  hacer \t  dedo ')).toBe('hacer dedo')
    expect(tidyPhrase('ni en pedo')).toBe('ni en pedo')
    expect(tidyPhrase('  casa ')).toBe('casa')
  })

  it('the duplicate key ignores case, extra spaces and the marks around a phrase (¿Cuánto sale? = cuánto sale), but not accents (no folding, as for words)', () => {
    expect(phraseKey('¿Cuánto sale?')).toBe('cuánto sale')
    expect(phraseKey('  CUÁNTO   sale ')).toBe('cuánto sale')
    expect(phraseKey('¡Ni en pedo!')).toBe(phraseKey('ni en pedo'))
    expect(phraseKey('sí, claro')).toBe(phraseKey('sí claro'))
    expect(phraseKey('cuanto sale')).not.toBe(phraseKey('cuánto sale'))
  })
})

describe('the typed phrase', () => {
  it('up to six words and 50 characters, whitespace tidied; the word rules are as they were', () => {
    expect(MAX_PHRASE_WORDS).toBe(6)
    expect(checkSpanish('  papel   higiénico ')).toEqual({ ok: true, word: 'papel higiénico' })
    expect(checkSpanish('a\tb')).toEqual({ ok: true, word: 'a b' })
    expect(checkSpanish('costar un ojo de la cara')).toEqual({ ok: true, word: 'costar un ojo de la cara' }) // six words
    expect(checkSpanish('uno dos tres cuatro cinco seis siete')).toEqual({ ok: false, problem: 'too-many-words' })
    expect(checkSpanish('a '.repeat(MAX_WORD_LENGTH / 2).trim() + ' b')).toEqual({ ok: false, problem: 'too-many-words' })
    expect(checkSpanish('abcdefghij '.repeat(5).trim())).toEqual({ ok: false, problem: 'too-long' }) // 54 characters, five words
    expect(checkSpanish('abcdefghi '.repeat(5).trim())).toEqual({ ok: true, word: 'abcdefghi '.repeat(5).trim() }) // 49
    expect(checkSpanish('')).toEqual({ ok: false, problem: 'empty' })
    expect(checkSpanish('a'.repeat(MAX_WORD_LENGTH + 1))).toEqual({ ok: false, problem: 'too-long' })
    expect(checkSpanish(' Zapallito ')).toEqual({ ok: true, word: 'Zapallito' })
  })

  it('the marks of a Spanish phrase are allowed (¿ ? ¡ ! , . ; : -), keeping the casing as typed; digits, symbols and markup are not', () => {
    for (const ok of ['¿Cuánto sale?', '¿Me cobrás?', '¡Qué onda!', 'sí, claro', 'hasta luego.', 'dar-se cuenta', "¿Qué pasó, che?"]) expect(checkSpanish(ok), ok).toMatchObject({ ok: true })
    expect(checkSpanish('¿Cuánto sale?')).toEqual({ ok: true, word: '¿Cuánto sale?' })
    for (const bad of ['tener 3 años', 'a <b> c', 'a_b c', 'a @ b', 'a/b c', 'ab\u0000 cd']) expect(checkSpanish(bad), bad).toEqual({ ok: false, problem: 'characters' })
  })

  it('a single word keeps the old rule exactly: one token of any letters, 50 characters, nothing else checked', () => {
    expect(checkSpanish('a-b')).toMatchObject({ ok: true })
    expect(checkSpanish('abc123')).toMatchObject({ ok: true })
    expect(checkSpanish('привет')).toMatchObject({ ok: true })
  })
})

describe('the duplicate check for phrases', () => {
  const words: Word[] = [makeWord('¿Cuánto sale?', { isCustom: true, pos: 'expression' }), makeWord('papel higiénico', { isCustom: true, pos: 'phrase' }), makeWord('café', { rank: 3 })]

  it('the same phrase typed without the marks, in another case or with extra spaces is the same phrase', () => {
    expect(findDuplicate(words, 'cuánto sale')?.word.esWord).toBe('¿Cuánto sale?')
    expect(findDuplicate(words, '  ¿CUÁNTO   SALE?')?.word.esWord).toBe('¿Cuánto sale?')
    expect(findDuplicate(words, 'Papel  higiénico')?.via).toBe('es_word')
    expect(findDuplicate(words, 'papel higienico')).toBeNull() // accents are never folded
    expect(findDuplicate(words, 'papel')).toBeNull()
  })

  it('a word is checked as before', () => {
    expect(findDuplicate(words, ' CAFÉ ')?.word.esWord).toBe('café')
    expect(findDuplicate(words, 'cafe')).toBeNull()
  })
})

describe('the offer in the Words list', () => {
  it('a phrase of two to six words in Latin letters, with ¿ ¡ in front and ? ! behind, is offered lower-cased with one space between words', () => {
    expect(ownWordFromQuery('hacer dedo')).toBe('hacer dedo')
    expect(ownWordFromQuery('  Hacer   Dedo ')).toBe('hacer dedo')
    expect(ownWordFromQuery('¿Cuánto sale?')).toBe('¿cuánto sale?')
    expect(ownWordFromQuery('¡Ni en pedo!')).toBe('¡ni en pedo!')
    expect(ownWordFromQuery('costar un ojo de la cara')).toBe('costar un ojo de la cara')
    expect(ownWordFromQuery('mañana temprano')).toBe('mañana temprano')
  })

  it('nothing else is: seven words, another script or digits in a phrase, marks in the middle, a mark alone, a lone ¿a?', () => {
    for (const query of ['uno dos tres cuatro cinco seis siete', 'hacer привет', 'tener 3 años', 'hacer, dedo', 'hacer ? dedo', '¿ ?', 'hacer dedo!!', '¿a?', 'a b <b>']) expect(ownWordFromQuery(query), query).toBeNull()
  })
})

describe('a phrase is a custom word', () => {
  const phrase = (over: Partial<WordValues> = {}): WordValues => ({ ...blankValues(), esWord: 'sacar turno', pos: 'phrase', enTranslation: 'to get an appointment', ruTranslation: 'записаться на приём', ...over })

  it('it saves with its type as pos, and its words with one plain space', () => {
    expect(checkSave(phrase())).toEqual({ ok: true })
    expect(rowFromValues(phrase({ esWord: ' sacar \t turno ', pos: 'idiom' }))).toMatchObject({ es_word: 'sacar turno', pos: 'idiom' })
    expect(rowFromValues(phrase({ pos: 'expression' })).pos).toBe('expression')
  })

  it('it needs both translations and a type, like a word', () => {
    expect(checkSave(phrase({ pos: null }))).toEqual({ ok: false, problem: 'pos' })
    expect(checkSave(phrase({ ruTranslation: '' }))).toEqual({ ok: false, problem: 'translations' })
    expect(checkSave(phrase({ esWord: 'uno dos tres cuatro cinco seis siete' }))).toEqual({ ok: false, problem: 'word' })
  })

  it('editing it opens with its type; an unknown pos on a phrase reads as phrase, on a word as Other', () => {
    expect(valuesOf(makeWord('ni en pedo', { isCustom: true, pos: 'idiom' })).pos).toBe('idiom')
    expect(valuesOf(makeWord('ni en pedo', { isCustom: true, pos: 'custom' })).pos).toBe('phrase')
    expect(valuesOf(makeWord('zapallito', { isCustom: true, pos: 'custom' })).pos).toBe('custom')
    expect(valuesOf(makeWord('zapallito', { isCustom: true, pos: 'idiom' })).pos).toBe('custom') // a word cannot be an idiom
  })

  it('the stored row comes back as a word with the type in pos, reviewable, with no article, no Cloze and a label', () => {
    const word = customWordFromRow({ ...rowFromValues(phrase({ exampleSentence: 'Ayer saqué turno con el médico.', wordFormInExample: 'saqué turno' })) })
    expect(word.pos).toBe('phrase')
    expect(word.isCustom).toBe(true)
    expect(isReviewablePos(word.pos)).toBe(true)
    expect(genderArticle({ ...word, gender: { article: 'el', form: 'sacar turno' } as never, pos: 'n' })).toBeNull() // custom words never take one, phrase or not
    expect(clozeTarget(word)).toBeNull() // two words are never a blank
    expect(showPosBadge(word)).toBe(true)
    expect(posLabel('phrase')).toBe('Phrase')
    expect(posLabel('expression')).toBe('Expression')
    expect(posLabel('idiom')).toBe('Idiom')
  })
})

describe('the example: the stored span is what is highlighted', () => {
  const at = (sentence: string, form: string | null, esWord: string, pos = 'phrase') => {
    const word = customWordFromRow({ es_word: esWord, en_translation: 'x', ru_translation: 'y', example_sentence: sentence, word_form_in_example: form, pos } as never)
    const { range } = highlightTarget(word)
    return range ? sentence.slice(range.start, range.end) : null
  }

  it('an inflected span, a negated span with its pronoun, and a question without its marks', () => {
    expect(at('Ayer saqué turno con el médico.', 'saqué turno', 'sacar turno')).toBe('saqué turno')
    expect(at('Le hablé todo el viaje, pero no me dio bola.', 'no me dio bola', 'no dar bola', 'idiom')).toBe('no me dio bola')
    expect(at('Hola, ¿tenés cambio de quinientos?', 'tenés cambio', '¿Tenés cambio?', 'expression')).toBe('tenés cambio')
  })

  it('a phrase added by hand with no stored span is still found when the sentence has it as typed, marks aside', () => {
    expect(at('Disculpá, ¿cuánto sale este?', null, '¿Cuánto sale?', 'expression')).toBe('cuánto sale')
    expect(at('Se acabó el papel higiénico.', null, 'papel higiénico')).toBe('papel higiénico')
  })

  it('a span the sentence no longer has is dropped, and the card highlights nothing', () => {
    const word = customWordFromRow({ es_word: 'sacar turno', en_translation: 'x', ru_translation: 'y', example_sentence: 'Quiero un turno.', word_form_in_example: 'saqué turno', pos: 'phrase' } as never)
    expect(word.wordFormInExample).toBeNull()
    expect(highlightTarget(word).range).toBeNull()
  })
})

describe('searching for a phrase', () => {
  const words = [makeWord('¿Cuánto sale?', { isCustom: true, pos: 'expression', rank: null }), makeWord('¡Qué onda!', { isCustom: true, pos: 'expression', rank: null }), makeWord('salir', { rank: 5 })]

  it('the marks neither have to be typed nor get in the way', () => {
    for (const q of ['cuanto sale', 'Cuánto sale?', '¿cuanto', 'cuánto', 'sale', 'que onda', 'onda']) expect(searchWords(words, q).length, q).toBeGreaterThan(0)
    expect(searchWords(words, 'cuanto sale')[0].word.esWord).toBe('¿Cuánto sale?')
    expect(searchWords(words, '¿cuánto sale?')[0].word.esWord).toBe('¿Cuánto sale?')
    expect(searchWords(words, 'sale').map((h) => h.word.esWord)).toContain('¿Cuánto sale?')
    expect(searchWords(words, 'onda').map((h) => h.word.esWord)).toEqual(['¡Qué onda!'])
  })

  it('a phrase that starts with the query is a prefix hit, one that has it later a word-start hit', () => {
    const [first] = searchWords(words, 'cuanto')
    expect(first.word.esWord).toBe('¿Cuánto sale?')
    expect(searchWords(words, 'sal').map((h) => h.word.esWord)).toEqual(['salir', '¿Cuánto sale?'])
  })
})

describe('the transcription of a phrase', () => {
  it('the marks around its words are not letters to read: ¿Cuánto sale? is transcribed word by word', () => {
    expect(transcriptionText('¿Cuánto sale?')).toBe(transcriptionText('Cuánto sale'))
    expect(transcribe('¿Cuánto sale?')).not.toBeNull()
    expect(transcriptionText('¿Me cobrás?')).toBe(transcriptionText('Me cobrás')) // the capital the sentence starts with stays
    expect(transcriptionText('¡Ni en pedo!')).toBe(transcriptionText('Ni en pedo'))
    expect(transcriptionText('sí, claro')).toBe(transcriptionText('sí claro'))
    expect(transcriptionText('hasta luego.')).toBe(transcriptionText('hasta luego'))
    expect(transcriptionText('¿Qué onda?')).not.toMatch(/[¿?]/)
  })

  it('a single form is as before: an abbreviation with its dot, a lone mark and digits still have none', () => {
    expect(transcribe('Sr.')).toBeNull()
    expect(transcribe('¿')).toBeNull()
    expect(transcribe('a1')).toBeNull()
    expect(transcribe('tener 3 años')).toBeNull()
  })

  it('a phrase the person added is transcribed; a word the person added is not (the text is theirs, and may not be Spanish)', () => {
    expect(transcriptionFor(makeWord('papel higiénico', { isCustom: true, pos: 'phrase' }))).not.toBeNull()
    expect(transcriptionFor(makeWord('¿Cuánto sale?', { isCustom: true, pos: 'expression' }))).not.toBeNull()
    expect(transcriptionFor(makeWord('zapallito', { isCustom: true, pos: 'n' }))).toBeNull()
  })
})

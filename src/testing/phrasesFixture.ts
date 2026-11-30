// Phrases of every shape for the harnesses of the real-browser layout tests (src/lib/phrases.browser.test.ts): short and long, with and without marks, the three kinds, and the
// longest a phrase can be made of unbreakable words (50 characters: a headword that cannot wrap except between its words).
import type { Word } from '../data/types'
import { makeWord } from './makeWord'

export interface PhraseFixture {
  es: string
  pos: 'phrase' | 'expression' | 'idiom'
  en: string
  ru: string
  example: string
  form: string
}

export const PHRASE_FIXTURES: readonly PhraseFixture[] = [
  { es: 'papel higiénico', pos: 'phrase', en: 'toilet paper', ru: 'туалетная бумага', example: 'Se acabó el papel higiénico.', form: 'papel higiénico' },
  { es: 'costar un ojo de la cara', pos: 'idiom', en: 'to cost an arm and a leg; lit. an eye of the face', ru: 'стоить очень дорого (букв. глаз с лица)', example: 'Ese auto cuesta un ojo de la cara.', form: 'cuesta un ojo de la cara' },
  { es: '¿Cuánto sale?', pos: 'expression', en: 'How much is it?', ru: 'Сколько это стоит?', example: 'Disculpá, ¿cuánto sale este?', form: 'cuánto sale' },
  { es: 'no dar bola', pos: 'idiom', en: 'to ignore', ru: 'игнорировать', example: 'Le hablé todo el viaje, pero no me dio bola.', form: 'no me dio bola' },
  { es: 'tener ganas de', pos: 'phrase', en: 'to feel like', ru: 'хотеть', example: 'Tengo ganas de salir.', form: 'Tengo ganas de' },
  { es: 'a lo mejor', pos: 'expression', en: 'maybe', ru: 'может быть', example: 'A lo mejor llueve mañana.', form: 'A lo mejor' },
  { es: 'estar de acuerdo', pos: 'phrase', en: 'to agree', ru: 'быть согласным', example: 'Estoy de acuerdo con vos.', form: 'Estoy de acuerdo' },
  { es: 'sacar a alguien de sus casillas', pos: 'idiom', en: 'to drive someone up the wall', ru: 'выводить кого-то из себя', example: 'Ese ruido me saca de mis casillas.', form: 'saca de mis casillas' },
  { es: 'desafortunadamente estacionamiento infraestructura', pos: 'phrase', en: 'the longest phrase there can be', ru: 'самая длинная фраза из возможных', example: 'Es desafortunadamente estacionamiento infraestructura, dije.', form: 'desafortunadamente estacionamiento infraestructura' },
  { es: '¿Me das una mano?', pos: 'expression', en: 'Can you give me a hand?', ru: 'Не поможешь?', example: '¿Me das una mano para mudar los muebles?', form: 'Me das una mano' },
  { es: 'ni en pedo', pos: 'idiom', en: 'no way', ru: 'ни за что', example: 'Ni en pedo voy a correr a las seis.', form: 'Ni en pedo' },
  { es: 'por las dudas', pos: 'expression', en: 'just in case', ru: 'на всякий случай', example: 'Llevé paraguas por las dudas.', form: 'por las dudas' },
]

/** A phrase as a word the person added. */
export const phraseWord = (p: PhraseFixture, over: Partial<Word> = {}): Word =>
  makeWord(p.es, { isCustom: true, rank: null, pos: p.pos, enTranslation: p.en, ruTranslation: p.ru, exampleSentence: p.example, wordFormInExample: p.form, exampleTranslationEn: 'x', exampleTranslationRu: 'у', ...over })

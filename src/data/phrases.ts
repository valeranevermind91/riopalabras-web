// A phrase is a custom word with a space in it: two or more words used together (papel higiénico, sacar turno, a lo mejor, ni en pedo, ¿Cuánto sale?). Nothing about it is
// stored but its es_word and a pos that says what kind it is, one of three codes (user_words has no check on pos). Everything else is derived from the text.

/** The most words a phrase may have (the proxy refuses more). */
export const MAX_PHRASE_WORDS = 6

/** The kinds of phrase, in the order the form offers them: an ordinary combination of words, an expression (a set formula or question), an idiom (the meaning is not in the words). */
export const PHRASE_POS = ['phrase', 'expression', 'idiom'] as const
export type PhrasePos = (typeof PHRASE_POS)[number]

export const isPhrasePos = (pos: string | null | undefined): pos is PhrasePos => (PHRASE_POS as readonly string[]).includes(pos ?? '')

/** Whether a typed value is a phrase: it has whitespace inside once trimmed. */
export const isPhrase = (text: string): boolean => /\s/.test(text.trim())

/** The text trimmed, with every run of whitespace (a tab, a non-breaking space) one plain space: how a phrase is stored and asked about. */
export const tidyPhrase = (text: string): string => text.trim().replace(/\s+/g, ' ')

/** The marks that may stand in a Spanish phrase: opening and closing question and exclamation marks, a comma, a full stop, a semicolon, a colon. */
export const PHRASE_MARKS = '¿¡?!,.;:'

/**
 * What two phrases are compared by, to say one is already there: lower-cased, the marks around the words left out (¿Cuánto sale? is cuánto sale), one space between words.
 * Accents are never folded, as for words (café is not cafe). It is only for that check: the key of every table is still wordKey, the text as stored.
 */
export function phraseKey(text: string): string {
  return tidyPhrase(text).toLowerCase().replace(/[¿¡?!,.;:]/g, '').replace(/\s+/g, ' ').trim()
}

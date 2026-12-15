import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WordCard } from '../components/WordCard'
import { parseSettings } from '../data/settings'
import { guessFirstPatch } from '../data/settingsActions'
import { makeWord } from '../testing/makeWord'

/** "Guess the translation first": the setting, and what a closed card leaves out of the page. The screen's behaviour is in src/lib/learnGuess.browser.test.ts. */
describe('the guess_first setting', () => {
  it('is on when nothing is stored, and off only when stored so', () => {
    expect(parseSettings({}).guessFirst).toBe(true)
    expect(parseSettings(guessFirstPatch(false)).guessFirst).toBe(false)
    expect(parseSettings(guessFirstPatch(true)).guessFirst).toBe(true)
  })
})

describe('a closed card', () => {
  const settings = parseSettings({})
  const word = (over = {}) =>
    makeWord('ordenador', { enTranslation: 'computer', ruTranslation: 'компьютер', exampleSentence: 'El ordenador no anda.', wordFormInExample: 'ordenador', exampleTranslationEn: 'The computer is broken.', exampleTranslationRu: 'Компьютер не работает.', isCustom: true, rank: null, esStandard: 'computadora', isRioplatenseVariant: true, ...over })
  const html = (w: ReturnType<typeof word>) => renderToStaticMarkup(createElement(WordCard, { word: w, settings, concealed: { onReveal: () => {} } }))

  it('has the headword and the sentence, and nothing that tells the meaning', () => {
    const page = html(word())
    expect(page).toContain('wc-headword')
    expect(page).toContain('<mark>ordenador</mark>')
    for (const hidden of ['computer', 'компьютер', 'Компьютер', 'computadora', 'wc-translation', 'wc-relation', 'wc-note']) expect(page, hidden).not.toContain(hidden)
    expect(page).toContain('What do you think the word means?')
  })

  it('asks about a phrase for a phrase', () => {
    expect(html(word({ esWord: 'dar bola', exampleSentence: 'No me dio bola.', wordFormInExample: 'dio bola', pos: 'idiom' }))).toContain('What do you think the phrase means?')
  })
})

import { effectiveExample } from '../data/headword'
import { isPhrase } from '../data/phrases'
import { posLabel, showPosBadge } from '../data/pos'
import { headwordRegion, headwordRegister, isRioplatenseWord, relationFor, translationsFor } from '../data/relation'
import { translationLines, type TranslationFlags } from '../data/translations'
import type { Word } from '../data/types'
import { wantsTranscription } from '../data/wordTranscription'
import { getLanguage } from '../lib/language'
import { strings } from '../strings'
import { CardHeadword } from './CardHeadword'
import { HighlightedSentence } from './HighlightedSentence'
import { RegionTag } from './RegionTag'
import { RegisterLabel } from './RegisterLabel'
import { RelationLines, RelationNote } from './RelationBlock'

export function TranslationRow({ label, text }: { label: string; text: string }) {
  return (
    <div className="wc-row">
      <span className="wc-row-label">{label}:</span>
      <span className="wc-row-text">{text}</span>
    </div>
  )
}

/** Highlighted example sentence with its translations, one line per enabled language (the overlay's example when there is one); renders nothing when there is no example. */
export function ExampleBlock({ word, settings }: { word: Word; settings: TranslationFlags }) {
  const example = effectiveExample(word)
  if (example.sentence.trim() === '') return null

  return (
    <section className="wc-example">
      <HighlightedSentence word={word} />
      {translationLines({ ru: example.ru, en: example.en }, settings).map((line) => (
        <p key={line.lang} className="wc-translation">
          {line.text}
        </p>
      ))}
    </section>
  )
}

/** The word's translation rows, one per enabled language that has text (RU first), the language that has text if none does. */
export function TranslationRows({ word, settings }: { word: Word; settings: TranslationFlags }) {
  const lines = translationLines(translationsFor(word), settings)
  if (lines.length === 0) return null
  return (
    <div className="wc-translations">
      {lines.map((line) => (
        <TranslationRow key={line.lang} label={line.label} text={line.text} />
      ))}
    </div>
  )
}

/**
 * A word's full card: pills, headword, the standard-word line, then the example, the translations and the note. Shared by Learn, the Review answer, the word of the day and the Debug preview.
 *
 * `concealed` (Learn, "Guess the translation first"): only what is Spanish is drawn (pills, headword, the sentence), and under it the question that opens the rest.
 * Everything that tells the meaning is left out of the page, not merely out of sight. `opening` marks the card that was just opened, so what appeared fades in.
 */
export function WordCard({ word, settings, concealed, opening }: { word: Word; settings: TranslationFlags & { readonly showTranscription?: boolean }; concealed?: { onReveal: () => void }; opening?: boolean }) {
  const relation = relationFor(word)

  return (
    <article className={concealed ? 'word-card is-concealed' : opening ? 'word-card is-opening' : 'word-card'}>
      <div className="wc-meta">
        {isRioplatenseWord(word) && <span className="wc-rio">{strings.rio.pill}</span>}
        <RegionTag region={headwordRegion(word)} />
        {showPosBadge(word) && <span className="wc-pos">{posLabel(word.pos)}</span>}
        <RegisterLabel register={headwordRegister(word)} />
      </div>

      <CardHeadword word={word} transcribe={wantsTranscription(settings, getLanguage())} />

      {concealed ? (
        <>
          <hr className="wc-divider" />
          {effectiveExample(word).sentence.trim() !== '' && (
            <section className="wc-example">
              <HighlightedSentence word={word} />
            </section>
          )}
          {/* the whole card takes a tap (Learn's swipe area); this is the same action for a keyboard and a screen reader, and what says so */}
          <button type="button" className="wc-guess" onClick={concealed.onReveal}>
            <span>{isPhrase(word.esWord) ? strings.learn.guessPhrase : strings.learn.guessWord}</span>
            <strong>{strings.learn.guessTap}</strong>
          </button>
        </>
      ) : (
        <>
          <RelationLines relation={relation} settings={settings} />

          <hr className="wc-divider" />

          <ExampleBlock word={word} settings={settings} />

          <TranslationRows word={word} settings={settings} />

          <RelationNote relation={relation} settings={settings} />
        </>
      )}
    </article>
  )
}

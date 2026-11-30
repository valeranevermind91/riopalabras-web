import { useEffect, useRef, useState } from 'react'
import { CUSTOM_REGIONS, CUSTOM_REGISTERS, customRegion, customRegister } from '../data/customMarks'
import { POS_CODES, checkSpanish, fillBlanks, findDuplicate, type Duplicate, type PosCode, type WordValues } from '../data/customWords'
import { PHRASE_POS, isPhrase, isPhrasePos } from '../data/phrases'
import { BottomSheet } from './WordsSheets'
import { SpellingNote } from './SpellingNote'
import { enrichFailureMessage, isRetryable, noEnrichment, type EnrichFailure, type EnrichResult } from '../data/enrich'
import type { Word } from '../data/types'
import { strings } from '../strings'

const f = strings.words.form

/** What a screen does with the form's values: saves them, or says why not. */
export type SubmitResult = { status: 'added' | 'saved' } | { status: 'invalid'; problem: string } | { status: 'duplicate'; duplicate: Duplicate }

interface WordFormProps {
  /** A new word (word and part of speech first, then a lookup, then the details), or an existing one (straight to the details). */
  existing: Word | null
  words: readonly Word[]
  initial: WordValues
  /** The lookup that fills in a new word's translations. Only adding uses it: editing is for fixing fields by hand. */
  enrich?: (input: { word: string; pos: string | null }) => Promise<EnrichResult>
  onSubmit: (values: WordValues) => SubmitResult
  onDone: (result: { status: 'added' | 'saved' }) => void
  /** Leave without saving (asked for only once something has been filled in). */
  onCancel: () => void
  onOpenExisting: (word: Word) => void
  /**
   * The form takes Back (Telegram's or the page's) while it is open: with something filled in it asks before leaving, with
   * nothing it just closes. The screen that shows the form does not register its own handler meanwhile.
   */
  registerBack?: (handler: (() => boolean) | null) => void
}

type Phase = 'word' | 'details'
type Notice = { tone: 'error' | 'info'; text: string }
/** The lookup did not recognise the typed word: what was typed, and the likely spelling when there is one. */
type Spelling = { typed: string; suggestion: string | null }

/**
 * The form for adding a word or phrase, or editing one. Adding: the Spanish word and its part of speech (a phrase has none to pick: its kind is guessed by the lookup, and
 * changed in the details), then a duplicate check (nothing is written on a hit), then a lookup of the translations that never waits longer than its timeout and never blocks
 * typing them by hand, then the details. Every field can be changed before saving; both translations are required.
 */
export function WordForm({ existing, words, initial, enrich = noEnrichment, onSubmit, onDone, onCancel, onOpenExisting, registerBack }: WordFormProps) {
  const editing = existing !== null
  const [phase, setPhase] = useState<Phase>(editing ? 'details' : 'word')
  const [values, setValues] = useState<WordValues>(initial)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null)
  const [looking, setLooking] = useState(false)
  // Why the last lookup failed (null: it did not, or none was made): the details step offers to ask again when asking again could help.
  const [failure, setFailure] = useState<EnrichFailure | null>(null)
  const [spelling, setSpelling] = useState<Spelling | null>(null)
  // Every word this form has looked up (lowercased): a suggestion for one of them is not offered again, so "Did you mean" cannot go back and forth.
  const tried = useRef(new Set<string>())
  // Each lookup has a number; an answer that is no longer the latest (the user stopped waiting, left) is ignored.
  const lookup = useRef(0)
  // Whether the person has picked the kind of a phrase themselves: a later lookup (Try again) then leaves it alone instead of guessing it again.
  const kindPicked = useRef(false)
  useEffect(
    () => () => {
      lookup.current++
    },
    [],
  )

  const set = (patch: Partial<WordValues>) => setValues((v) => ({ ...v, ...patch }))

  // Leaving with something filled in (or filled in for the user by the lookup) asks first; an untouched form just closes.
  const [asking, setAsking] = useState(false)
  const dirty = JSON.stringify(values) !== JSON.stringify(initial)
  const requestClose = () => {
    if (dirty) setAsking(true)
    else onCancel()
  }
  useEffect(() => {
    if (!registerBack) return
    registerBack(() => {
      if (asking) setAsking(false)
      else if (dirty) setAsking(true)
      else onCancel()
      return true
    })
    return () => registerBack(null)
  }, [registerBack, asking, dirty, onCancel])
  const discardSheet = asking && (
    <BottomSheet label={f.discardTitle} onClose={() => setAsking(false)}>
      <div className="confirm-delete">
        <h2>{f.discardTitle}</h2>
        <p>{f.discardBody}</p>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary btn-danger" onClick={onCancel}>
            {f.discard}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setAsking(false)}>
            {f.keepEditing}
          </button>
        </div>
      </div>
    </BottomSheet>
  )

  // `again`: asked for by tapping "Try the lookup again" on the details step. The form is already on screen with whatever the person has typed, so the
  // answer only fills the blanks (fillBlanks) and the form is not replaced.
  const runLookup = async (current: WordValues, again = false) => {
    const id = ++lookup.current
    setLooking(true)
    setNotice(again ? { tone: 'info', text: f.looking } : null)
    setSpelling(null)
    tried.current.add(current.esWord.trim().toLowerCase())
    const result = await enrich({ word: current.esWord.trim(), pos: isPhrase(current.esWord) ? null : current.pos })
    if (id !== lookup.current) return
    setLooking(false)
    if (result.ok) {
      const { value: answer, notRecognised } = result
      const { phraseType, ...value } = answer // the kind is not a field: it is the phrase's pos
      const kind = (held: WordValues) => (isPhrase(held.esWord) && phraseType && !kindPicked.current ? phraseType : held.pos)
      setFailure(null)
      setValues(again ? (held) => ({ ...fillBlanks(held, value), pos: kind(held) }) : { ...current, ...value, pos: kind(current) })
      if (notRecognised) {
        // The fields are for the word the proxy believes was meant; the word itself stays as typed until the user decides.
        const offered = notRecognised.suggestion !== null && !tried.current.has(notRecognised.suggestion.toLowerCase()) ? notRecognised.suggestion : null
        setSpelling({ typed: current.esWord.trim(), suggestion: offered })
      } else {
        setNotice({ tone: 'info', text: f.filled })
      }
    } else {
      setFailure(result.failure)
      setNotice({ tone: 'error', text: enrichFailureMessage(result.failure) })
    }
    setPhase('details')
  }

  const stopWaiting = () => {
    lookup.current++
    setLooking(false)
    setNotice(null)
    setPhase('details')
  }

  // From the word and part of speech to the details: the word is checked, then looked up in the user's words (nothing is written on a hit), then looked up.
  const proceed = (initialCandidate: WordValues) => {
    let candidate = initialCandidate
    const spanish = checkSpanish(candidate.esWord)
    if (!spanish.ok) return setNotice({ tone: 'error', text: f.problems[spanish.problem] })
    // a phrase has a kind, "phrase" until the lookup says otherwise; a word has a part of speech, which a phrase's kind is not
    const phrase = isPhrase(spanish.word)
    const pos = phrase ? (isPhrasePos(candidate.pos) ? candidate.pos : 'phrase') : isPhrasePos(candidate.pos) ? null : candidate.pos
    if (!pos) return setNotice({ tone: 'error', text: f.problems.pos })
    candidate = { ...candidate, pos }
    kindPicked.current = false
    const found = findDuplicate(words, spanish.word)
    if (found) {
      setNotice(null)
      return setDuplicate(found)
    }
    setDuplicate(null)
    void runLookup({ ...candidate, esWord: spanish.word })
  }

  const next = (e: { preventDefault: () => void }) => {
    e.preventDefault()
    proceed(values)
  }

  // "Use the suggestion": the whole thing again for the corrected spelling, from a blank form. The duplicate check comes first (the corrected word may
  // already be in the dictionary, and a duplicate stops here as it always does), then a fresh lookup: nothing from the first answer is kept.
  const acceptSuggestion = () => {
    if (!spelling?.suggestion) return
    const candidate: WordValues = { ...initial, esWord: spelling.suggestion, pos: values.pos }
    lookup.current++ // an answer still on its way is for the old word
    setSpelling(null)
    setNotice(null)
    setValues(candidate)
    setPhase('word')
    proceed(candidate)
  }

  const save = (e: { preventDefault: () => void }) => {
    e.preventDefault()
    const result = onSubmit(values)
    if (result.status === 'invalid') return setNotice({ tone: 'error', text: f.problems[result.problem] ?? result.problem })
    if (result.status === 'duplicate') {
      setPhase('word')
      return setDuplicate(result.duplicate)
    }
    onDone(result)
  }

  if (phase === 'word') {
    return (
      <form className="word-form" onSubmit={next} noValidate>
        <label className="form-field">
          <span className="form-label">{f.spanish}</span>
          <input
            className="form-input"
            lang="es"
            value={values.esWord}
            disabled={looking}
            autoFocus
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              // a word and a phrase have different kinds of pos: what was picked for the one is not an answer for the other
              set({ esWord: e.target.value, ...(isPhrase(e.target.value) !== isPhrase(values.esWord) ? { pos: null } : {}) })
              setDuplicate(null)
              setNotice(null)
              setSpelling(null)
            }}
          />
          <span className="form-hint">{f.spanishHint}</span>
        </label>

        {!isPhrase(values.esWord) && (
          <fieldset className="form-field" disabled={looking}>
            <legend className="form-label">{f.pos}</legend>
            <div className="form-pos" role="radiogroup" aria-label={f.pos}>
              {POS_CODES.map((code: PosCode) => (
                <button key={code} type="button" role="radio" aria-checked={values.pos === code} className={values.pos === code ? 'chip is-active' : 'chip'} onClick={() => set({ pos: code })}>
                  {f.posNames[code]}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {duplicate && (
          <div className="form-note is-error" role="alert">
            <p>{f.duplicate(values.esWord.trim(), duplicate.word.esWord, duplicate.via)}</p>
            <button type="button" className="link-btn" onClick={() => onOpenExisting(duplicate.word)}>
              {f.openExisting(duplicate.word.esWord)}
            </button>
          </div>
        )}
        {notice && (
          <p className={notice.tone === 'error' ? 'form-note is-error' : 'form-note'} role={notice.tone === 'error' ? 'alert' : 'status'}>
            {notice.text}
          </p>
        )}

        {looking ? (
          <div className="form-note" role="status">
            <p>{f.looking}</p>
            <button type="button" className="link-btn" onClick={stopWaiting}>
              {f.fillMyself}
            </button>
          </div>
        ) : (
          <div className="form-actions">
            <button type="submit" className="btn btn-primary">
              {f.continue}
            </button>
            <button type="button" className="btn btn-secondary" onClick={requestClose}>
              {f.cancel}
            </button>
          </div>
        )}
        {discardSheet}
      </form>
    )
  }

  return (
    <form className="word-form" onSubmit={save} noValidate>
      <div className="form-word">
        <strong>{values.esWord}</strong>
        <span className="form-word-pos">{values.pos ? f.posNames[values.pos] : ''}</span>
        {!editing && (
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setSpelling(null)
              setPhase('word')
            }}
          >
            {f.change}
          </button>
        )}
      </div>

      {isPhrase(values.esWord) && (
        <fieldset className="form-field">
          <legend className="form-label">{f.phraseKind}</legend>
          <div className="form-pos" role="radiogroup" aria-label={f.phraseKind}>
            {PHRASE_POS.map((code) => (
              <button
                key={code}
                type="button"
                role="radio"
                aria-checked={values.pos === code}
                className={values.pos === code ? 'chip is-active' : 'chip'}
                onClick={() => {
                  kindPicked.current = true
                  set({ pos: code })
                }}
              >
                {f.posNames[code]}
              </button>
            ))}
          </div>
          <span className="form-hint">{f.phraseKindHint}</span>
        </fieldset>
      )}

      {editing && !isPhrase(values.esWord) && (
        <fieldset className="form-field">
          <legend className="form-label">{f.pos}</legend>
          <div className="form-pos" role="radiogroup" aria-label={f.pos}>
            {POS_CODES.map((code: PosCode) => (
              <button key={code} type="button" role="radio" aria-checked={values.pos === code} className={values.pos === code ? 'chip is-active' : 'chip'} onClick={() => set({ pos: code })}>
                {f.posNames[code]}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {spelling && <SpellingNote typed={spelling.typed} suggestion={spelling.suggestion} onUse={acceptSuggestion} onKeep={() => setSpelling(null)} />}
      {notice && (
        <p className={notice.tone === 'error' ? 'form-note is-error' : 'form-note'} role={notice.tone === 'error' ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}
      {!editing && failure && isRetryable(failure) && !looking && (
        <button type="button" className="btn btn-secondary" onClick={() => void runLookup(values, true)}>
          {f.retry}
        </button>
      )}
      <label className="form-field">
        <span className="form-label">{f.ru}</span>
        <input className="form-input" lang="ru" value={values.ruTranslation} onChange={(e) => set({ ruTranslation: e.target.value })} />
      </label>
      <label className="form-field">
        <span className="form-label">{f.en}</span>
        <input className="form-input" lang="en" value={values.enTranslation} onChange={(e) => set({ enTranslation: e.target.value })} />
        <span className="form-hint">{f.translationsHint}</span>
      </label>
      <label className="form-field">
        <span className="form-label">{f.example}</span>
        <textarea className="form-input" lang="es" rows={2} value={values.exampleSentence} onChange={(e) => set({ exampleSentence: e.target.value })} />
      </label>
      <label className="form-field">
        <span className="form-label">{f.exampleEn}</span>
        <textarea className="form-input" lang="en" rows={2} value={values.exampleTranslationEn} onChange={(e) => set({ exampleTranslationEn: e.target.value })} />
      </label>
      <label className="form-field">
        <span className="form-label">{f.exampleRu}</span>
        <textarea className="form-input" lang="ru" rows={2} value={values.exampleTranslationRu} onChange={(e) => set({ exampleTranslationRu: e.target.value })} />
      </label>
      <div className="form-field">
        <label className="form-check">
          {/* a word that is itself Rioplatense has no Rioplatense equivalent: ticking the box clears the one the lookup may have given */}
          <input type="checkbox" checked={values.isRioplatenseVariant} onChange={(e) => set({ isRioplatenseVariant: e.target.checked, ...(e.target.checked ? { esRioplatense: null } : {}) })} />
          <span>{f.rioplatenseCheck}</span>
        </label>
        <span className="form-hint">{f.rioplatenseHint}</span>
      </div>
      {!values.isRioplatenseVariant && (
        <label className="form-field">
          <span className="form-label">{f.rioplatenseForm}</span>
          <input className="form-input" lang="es" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={values.esRioplatense ?? ''} onChange={(e) => set({ esRioplatense: e.target.value === '' ? null : e.target.value })} />
          <span className="form-hint">{f.rioplatenseFormHint}</span>
        </label>
      )}
      <label className="form-field">
        <span className="form-label">{f.standard}</span>
        <input className="form-input" lang="es" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={values.esStandard ?? ''} onChange={(e) => set({ esStandard: e.target.value })} />
        <span className="form-hint">{f.standardHint}</span>
      </label>
      <label className="form-field">
        <span className="form-label">{f.region}</span>
        <select className="form-input" value={values.region ?? ''} onChange={(e) => set({ region: customRegion(e.target.value) })}>
          <option value="">{f.regionBoth}</option>
          {CUSTOM_REGIONS.map((region) => (
            <option key={region} value={region}>
              {f.regionNames[region]}
            </option>
          ))}
        </select>
        <span className="form-hint">{f.regionHint}</span>
      </label>
      <label className="form-field">
        <span className="form-label">{f.register}</span>
        <select className="form-input" value={values.register ?? ''} onChange={(e) => set({ register: customRegister(e.target.value) })}>
          <option value="">{f.unknown}</option>
          {CUSTOM_REGISTERS.map((register) => (
            <option key={register} value={register}>
              {f.registerNames[register]}
            </option>
          ))}
        </select>
      </label>

      <div className="form-actions">
        <button type="submit" className="btn btn-primary">
          {f.save}
        </button>
        <button type="button" className="btn btn-secondary" onClick={requestClose}>
          {f.cancel}
        </button>
      </div>
      {discardSheet}
    </form>
  )
}

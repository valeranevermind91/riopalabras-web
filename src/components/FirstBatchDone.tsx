import { useState, type ReactNode } from 'react'
import { offerTimeChips, shownTime } from '../data/firstReminder'
import { genderArticle } from '../data/gender'
import { headword } from '../data/headword'
import { ALL_TIMES } from '../data/reminderTimes'
import { firstTranslation } from '../data/translations'
import type { UserSettings, Word } from '../data/types'
import { haptic } from '../lib/telegram'
import { strings } from '../strings'

interface FirstBatchDoneProps {
  /** The words the person has just learned. */
  words: readonly Word[]
  settings: UserSettings
  /** The reminder question: open, waiting for Telegram, or not there (answered, or never asked). */
  offer: 'open' | 'asking' | 'none'
  /** The time the first button offers ('HH:MM'). */
  time: string
  /** Turn the reminder on at `time`; `chosen` says the person picked it from the list and not with the first button. */
  onYes: (time: string, chosen: boolean) => void
  onNo: () => void
  /** What the answer led to; it takes the question's place. Null before an answer, and where nothing is asked. */
  answer: string | null
  /** The offer to practise these words, drawn at the foot of their card; null while the question is open and when there is nothing to practise with. */
  practice: ReactNode
  /** The line on why the words return, on a screen that asks nothing: it stands where the question would. */
  why: string | null
}

/**
 * The end of a person's first lesson: what they learned, one question about tomorrow, then the words in one card. The question and what its answer led to
 * stand in the same place, above the words. The other ways on come after the answer (the practice offer in the card, and PostBatch's buttons under it),
 * so that the question is not one button among several.
 */
export function FirstBatchDone({ words, settings, offer, time, onYes, onNo, answer, practice, why }: FirstBatchDoneProps) {
  const t = strings.learn
  const [picking, setPicking] = useState(false)
  const [chosen, setChosen] = useState(time)
  const [other, setOther] = useState(false)
  const done = words.length // the title's own number, so that the two can never disagree
  const goal = settings.dailyNewWordLimit
  const busy = offer === 'asking'
  const tap = (action: () => void) => () => {
    haptic('select')
    action()
  }

  return (
    <div className="first-done">
      <h2>{t.firstDoneTitle(words.length)}</h2>
      {goal > 0 && (
        <>
          <div className="bar first-done-bar" aria-hidden="true">
            <div className="bar-fill" style={{ width: `${Math.min(100, (done / goal) * 100)}%` }} />
          </div>
          <p className="first-done-count">{done >= goal ? strings.home.progressReached(done, goal) : strings.home.progress(done, goal)}</p>
        </>
      )}

      {offer !== 'none' && !picking && (
        <section className="first-ask" aria-labelledby="first-ask-title">
          <h3 id="first-ask-title">{t.firstReminderTitle}</h3>
          <p>{t.firstReminderNote}</p>
          <button type="button" className="btn btn-primary first-yes" disabled={busy} onClick={() => onYes(time, false)}>
            {t.firstReminderYes(shownTime(time))}
          </button>
          <button type="button" className="btn btn-secondary first-pick" disabled={busy} onClick={tap(() => setPicking(true))}>
            {t.firstReminderPick}
          </button>
          <button type="button" className="first-skip first-no" disabled={busy} onClick={onNo}>
            {t.reminderOfferNo}
          </button>
        </section>
      )}

      {offer !== 'none' && picking && (
        <section className="first-ask" aria-labelledby="first-ask-title">
          <h3 id="first-ask-title">{t.firstPickTitle}</h3>
          <p>{t.firstPickHint}</p>
          <div className="first-chips">
            {offerTimeChips(time).map((option) => {
              const on = !other && option === chosen
              return (
                <button
                  key={option}
                  type="button"
                  className={on ? 'first-chip is-on' : 'first-chip'}
                  aria-pressed={on}
                  disabled={busy}
                  onClick={tap(() => {
                    setOther(false)
                    setChosen(option)
                  })}
                >
                  {shownTime(option)}
                </button>
              )
            })}
            <button type="button" className={other ? 'first-chip is-on' : 'first-chip'} aria-pressed={other} disabled={busy} onClick={tap(() => setOther(true))}>
              {t.firstPickOther}
            </button>
          </div>
          {other && (
            <select className="first-select" aria-label={t.firstPickOtherLabel} value={chosen} disabled={busy} onChange={(event) => setChosen(event.target.value)}>
              {ALL_TIMES.map((option) => (
                <option key={option} value={option}>
                  {shownTime(option)}
                </option>
              ))}
            </select>
          )}
          <button type="button" className="btn btn-primary first-confirm" disabled={busy} onClick={() => onYes(chosen, true)}>
            {t.firstPickConfirm(shownTime(chosen))}
          </button>
          <button type="button" className="first-skip first-back" disabled={busy} onClick={tap(() => setPicking(false))}>
            {strings.onboarding.back}
          </button>
        </section>
      )}

      {why && <p className="post-batch-why">{why}</p>}

      {offer === 'none' && answer && (
        <p className="reminder-offer-answer" role="status">
          {answer}
        </p>
      )}

      {/* while a time is being chosen the card is out of the way; before and without that it stands under the question */}
      {(offer === 'none' || !picking) && (
        <div className="first-card">
          <WordList words={words} settings={settings} />
          {practice}
        </div>
      )}
    </div>
  )
}

function WordList({ words, settings }: { words: readonly Word[]; settings: UserSettings }) {
  return (
    <ul className="first-words">
      {words.map((word) => {
        const article = genderArticle(word)
        return (
          <li key={word.esWord}>
            <b lang="es">{article ? `${article} ${headword(word).text}` : headword(word).text}</b>
            <span>{firstTranslation({ ru: word.ruTranslation, en: word.enTranslation }, settings)?.text}</span>
          </li>
        )
      })}
    </ul>
  )
}

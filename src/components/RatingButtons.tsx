import type { Word } from '../data/types'
import { formatWhen, previewInterval } from '../sm2/sm2'
import { strings } from '../strings'

/** The four ratings. The labels are read when the buttons are drawn (not once at load), so they follow the interface language. */
const ratings = () =>
  [
    { quality: 1, label: strings.review.again, tone: 'again' },
    { quality: 2, label: strings.review.hard, tone: 'hard' },
    { quality: 3, label: strings.review.good, tone: 'good' },
    { quality: 4, label: strings.review.easy, tone: 'easy' },
  ] as const

/** The four SM-2 ratings (`hidden` keeps their place on screen, so the card above does not move when they appear), each previewing the interval it would schedule. The label carries the meaning; colour only reinforces it. */
export function RatingButtons({ word, onRate, hidden = false }: { word: Word; onRate: (quality: number) => void; hidden?: boolean }) {
  return (
    <div className={hidden ? 'rating is-hidden' : 'rating'} aria-hidden={hidden || undefined} inert={hidden || undefined}>
      <p className="rating-prompt">{strings.review.howWell}</p>
      <div className="rate-row" data-hint="rating">
        {ratings().map(({ quality, label, tone }) => (
          <button key={quality} type="button" className={`rate-btn rate-${tone}`} onClick={() => onRate(quality)}>
            <span className="rate-label">{label}</span>
            <small className="rate-interval">{formatWhen(previewInterval(word, quality))}</small>
          </button>
        ))}
      </div>
      <p className="rating-guide">{strings.review.ratingGuide}</p>
    </div>
  )
}

/**
 * What stands in place of the four ratings on a word that is back after an Again: a line that says why, one button, and a way to hide the word. On a word forgotten
 * `lapses` times (see data/lapses.ts) the line asks instead whether to keep it, and the two answers are of one size.
 */
export function ReturnButtons({ lapses, onKeep, onHide, hidden = false }: { lapses: number | null; onKeep: () => void; onHide: () => void; hidden?: boolean }) {
  const t = strings.review.returned
  return (
    <div className={hidden ? 'rating is-hidden' : 'rating'} aria-hidden={hidden || undefined} inert={hidden || undefined}>
      <p className="rating-recheck">{lapses === null ? t.note : t.leech(lapses)}</p>
      {lapses === null ? (
        <div className="return-actions">
          <button type="button" className="btn btn-primary" onClick={onKeep}>
            {t.ok}
          </button>
          <button type="button" className="known-btn" onClick={onHide}>
            {t.hide}
          </button>
        </div>
      ) : (
        <div className="return-actions is-leech">
          <button type="button" className="btn btn-primary" onClick={onKeep}>
            {t.keep}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onHide}>
            {t.remove}
          </button>
        </div>
      )}
    </div>
  )
}

import type { Word } from '../data/types'
import { formatWhen, previewInterval, RELEARN_MINUTES } from '../sm2/sm2'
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
 * The two answers on a word that is back after an Again, in place of the four ratings, with a line that says why they differ. «Еще раз» says when the word comes back: at the
 * end of this session (`comesBack`), or in ten minutes once it has had its turns here.
 */
export function RecheckButtons({ comesBack, onAnswer, hidden = false }: { comesBack: boolean; onAnswer: (remembered: boolean) => void; hidden?: boolean }) {
  const t = strings.review.recheck
  return (
    <div className={hidden ? 'rating is-hidden' : 'rating'} aria-hidden={hidden || undefined} inert={hidden || undefined}>
      <p className="rating-recheck">{t.note}</p>
      <div className="rate-row is-two">
        <button type="button" className="rate-btn rate-again" onClick={() => onAnswer(false)}>
          <span className="rate-label">{t.again}</span>
          <small className="rate-interval">{comesBack ? t.atEnd : t.inMinutes(RELEARN_MINUTES)}</small>
        </button>
        <button type="button" className="rate-btn rate-good" onClick={() => onAnswer(true)}>
          <span className="rate-label">{t.remember}</span>
          <small className="rate-interval">{formatWhen(1)}</small>
        </button>
      </div>
    </div>
  )
}

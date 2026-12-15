import { useEffect, useMemo, useRef, useState } from 'react'
import { HintBubble } from '../components/HintBubble'
import { RatingButtons, ReturnButtons } from '../components/RatingButtons'
import { ReviewCard } from '../components/ReviewCard'
import { ScreenHeader } from '../components/ScreenHeader'
import { UnsavedNotice } from '../components/UnsavedNotice'
import { buildReviewSession, createKeeper, createRater, dueWords, isReshown, requeueAgain, setHiddenInReview, withUpdate } from '../data/review'
import { headword } from '../data/headword'
import { leechCount, type LapseReader } from '../data/lapses'
import { UNDO_WINDOW_MS } from '../data/learn'
import { hintSeenPatch, reviewHint } from '../data/hints'
import type { MetricsRecorder } from '../data/metrics'
import { saveSetting } from '../data/settingsActions'
import type { ReviewLog } from '../data/reviewLog'
import type { Word } from '../data/types'
import type { UserData } from '../data/useUserData'
import type { WriteQueue } from '../data/writeQueue'
import { useCardTimer } from '../lib/cardTimer'
import { useDueClock } from '../lib/useDueClock'
import { useEarlierLapses } from '../lib/useEarlierLapses'
import { useExpiringOffer } from '../lib/useExpiringOffer'
import { haptic } from '../lib/telegram'
import { useVerticalSwipesOff } from '../lib/useVerticalSwipesOff'
import { isAgain } from '../sm2/sm2'
import { strings } from '../strings'

interface ReviewScreenProps {
  data: UserData
  queue: WriteQueue
  metrics: Pick<MetricsRecorder, 'recordReviewRating'> | null
  /** The review log (App makes it once the user is signed in). Without it nothing is logged. */
  reviewLog?: ReviewLog | null
  /** Reads the words' Again rows from the review log (App makes it once the user is signed in). Without it, or if it fails, no word is asked about as forgotten too often. */
  readLapses?: LapseReader | null
  onHome: () => void
  onLearn: () => void
  /** Only passed where Telegram's native BackButton isn't available. */
  onBack?: () => void
}

export function ReviewScreen({ data, queue, metrics, reviewLog, readLapses, onHome, onLearn, onBack }: ReviewScreenProps) {
  useVerticalSwipesOff() // the card scrolls inside itself: keep Telegram's swipe-down-to-minimize out of the way
  const [session, setSession] = useState(() => buildReviewSession(data.words, new Date()))
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [completed, setCompleted] = useState(false)
  const ratedIndex = useRef(-1)
  // The one-time bubbles on the rating buttons: one per card (the first unseen one, from the person's settings), shown when the answer is up and counted as seen when it is closed, which
  // any tap does, the rating included. `hintClosedAt` is the card it was closed on, so the second bubble waits for the next card and does not follow the first at once.
  const [hintClosedAt, setHintClosedAt] = useState(-1)
  // a word that is back after an Again is looked at, not rated: the bubbles are about the four buttons, so none on such a card
  const reshown = !completed && index < session.length && isReshown(session, index)
  const hint = revealed && !completed && !reshown && hintClosedAt !== index ? reviewHint(data.settings) : null
  const closeHint = () => {
    if (hint) {
      const patch = hintSeenPatch(data.getSettings(), hint)
      if (patch) saveSetting(patch, { applySettings: data.applySettings, queue })
    }
    setHintClosedAt(index)
  }
  // The review log: this session's id (a new one when "Continue" starts the next session), and when the card now in front of the user appeared.
  const [sessionId, setSessionId] = useState(() => reviewLog?.startSession() ?? null)
  const timer = useCardTimer() // the time on a card: null if the app was away meanwhile or it took over a minute (see cardTimer.ts)
  useEffect(() => {
    timer.start() // the first card is in front of the user from the moment the screen is
  }, [timer])
  const [{ rate, keep }] = useState(() => {
    const deps = {
      applyProgress: data.applyProgress,
      applySettings: data.applySettings,
      getSettings: data.getSettings,
      getWords: data.getWords,
      queue,
      ...(metrics ? { metrics } : {}),
      ...(reviewLog ? { log: reviewLog } : {}),
    }
    return { rate: createRater(deps), keep: createKeeper(deps) }
  })

  // How often each word of this sitting had been forgotten before it. `lapses` is the count the card in front asks about, fixed as the card arrives (the buttons never
  // change under a finger).
  const lapsesOf = useEarlierLapses(readLapses, session, sessionId)
  const [lapses, setLapses] = useState<number | null>(null)

  // The word just hidden from its card, with its Undo, for UNDO_WINDOW_MS; it stays on the screen that follows, the end screen included.
  const hides = { applyHidden: data.applyHidden, applyFavorite: data.applyFavorite, applySettings: data.applySettings, getSettings: data.getSettings, getWords: data.getWords, queue }
  const [undoOffer, setUndoOffer] = useExpiringOffer<Word>(UNDO_WINDOW_MS)

  const reveal = () => {
    if (revealed || completed) return
    haptic('tap')
    setRevealed(true)
  }

  const onRate = (quality: number) => {
    // One rating per card: a second tap before the next card renders is ignored.
    if (!revealed || ratedIndex.current === index) return
    ratedIndex.current = index
    haptic('select')

    const update = rate(session[index], quality, new Date(), true, { sessionId, durationMs: timer.stop() })

    // An Again brings the word back at the end of this sitting, as the rating left it, to be checked with two answers. The end is one card further on
    // whenever a word is brought back, so the session cannot finish with a word still owed, and the card counter's total never passes the ceiling.
    let cards = session
    if (isAgain(quality)) {
      cards = requeueAgain(session, withUpdate(session[index], update))
      setSession(cards)
    }
    next(cards)
  }

  // The answers on a word that is back after an Again: keep it (due tomorrow), or hide it. Neither brings it back again.
  const answerReturned = () => {
    if (!revealed || ratedIndex.current === index) return false
    ratedIndex.current = index
    haptic('select')
    return true
  }
  const onKeep = () => {
    if (!answerReturned()) return
    keep(session[index], new Date())
    next(session)
  }
  const onHide = () => {
    if (!answerReturned()) return
    setHiddenInReview(session[index], true, hides)
    setUndoOffer(session[index])
    next(session)
  }
  // Undo of a hide: the word is shown again and kept, as «Понятно» would have left it.
  const undoHide = () => {
    if (!undoOffer) return
    haptic('tap')
    setUndoOffer(null)
    setHiddenInReview(undoOffer, false, hides)
    keep(undoOffer, new Date())
  }

  // On to the card after this one, or the end of the session.
  function next(cards: readonly Word[]) {
    if (index >= cards.length - 1) {
      clock.refresh() // the count on the end screen is taken as of now, not as of when the screen opened
      setCompleted(true)
      // Ask the queue to send what is still waiting. Nothing here waits for it: the ratings are already applied in memory,
      // and if the network is gone they stay queued (and saved on the device) until it can be sent.
      void queue.flush().catch(() => {})
    } else {
      setIndex(index + 1)
      setLapses(isReshown(cards, index + 1) ? leechCount(lapsesOf(cards[index + 1].esWord)) : null)
      setRevealed(false)
      timer.start() // the next card is in front of the user from now
    }
  }

  // When a session ends, how many words are still due, and it stays true while the person sits on that screen: the count is taken at the moment of the
  // last rating (so anything that came due meanwhile counts), again when the next word rated Again comes due, and again when the app returns to the
  // foreground. It is the same clock Home counts from (useDueClock), and the same rule Continue draws its next session by (dueWords at the moment).
  const clock = useDueClock(data.words, { timed: completed })
  const left = useMemo(() => (completed ? dueWords(data.words, clock.asOf).length : 0), [completed, data.words, clock.asOf])

  // "Continue" and "Refresh": the next session, drawn from what is due now.
  const refresh = () => {
    haptic('tap')
    setSession(buildReviewSession(data.words, new Date()))
    setSessionId(reviewLog?.startSession() ?? null) // the next session is a new sitting in the log
    timer.start()
    setIndex(0)
    setRevealed(false)
    setCompleted(false)
    ratedIndex.current = -1
    setHintClosedAt(-1)
    setLapses(null)
    setUndoOffer(null)
  }

  const header = <ScreenHeader title={strings.review.title} onBack={onBack} />
  const undoBar = undoOffer && (
    <div className="learn-undo" role="status">
      <span>{strings.learn.wordHidden(headword(undoOffer).text)}</span>
      <button type="button" className="link-btn" onClick={undoHide}>
        {strings.learn.undo}
      </button>
    </div>
  )

  if (completed && left > 0) {
    return (
      <main className="screen">
        {header}
        <UnsavedNotice queue={queue} />
        {undoBar}
        <section className="post-batch">
          <h2>{strings.review.sessionDone}</h2>
          <p className="subtitle">{strings.review.sessionLeft(left)}</p>
          <div className="post-batch-actions">
            <button type="button" className="btn btn-primary" onClick={refresh}>
              {strings.review.continue}
            </button>
            <button type="button" className="btn btn-secondary" onClick={onHome}>
              {strings.common.backToHome}
            </button>
          </div>
        </section>
      </main>
    )
  }

  if (completed) {
    return (
      <main className="screen">
        {header}
        <UnsavedNotice queue={queue} />
        {undoBar}
        <section className="post-batch">
          <h2>{strings.review.allCaughtUp}</h2>
          <p className="subtitle">{strings.review.allCaughtUpSubtitle}</p>
          <div className="post-batch-actions">
            <button type="button" className="btn btn-primary" onClick={onHome}>
              {strings.common.backToHome}
            </button>
            <button type="button" className="btn btn-secondary" onClick={refresh}>
              {strings.review.refresh}
            </button>
          </div>
        </section>
      </main>
    )
  }

  if (session.length === 0) {
    return (
      <main className="screen">
        {header}
        <section className="post-batch">
          <h2>{strings.review.emptyTitle}</h2>
          <p className="subtitle">{strings.review.emptyMessage}</p>
          <div className="post-batch-actions">
            <button type="button" className="btn btn-primary" onClick={onLearn}>
              {strings.review.goLearn}
            </button>
            <button type="button" className="btn btn-secondary" onClick={onHome}>
              {strings.common.backToHome}
            </button>
          </div>
        </section>
      </main>
    )
  }

  const word = session[index]
  const progress = ((index + 1) / session.length) * 100

  return (
    <main className="screen fill">
      <header className="review-head">
        {onBack && (
          <button type="button" className="back-link" onClick={onBack}>
            ‹ {strings.common.back}
          </button>
        )}
        <div className="bar" role="progressbar" aria-label={strings.review.title} aria-valuemin={1} aria-valuemax={session.length} aria-valuenow={index + 1}>
          <div className="bar-fill" style={{ width: `${progress}%` }} />
        </div>
        <span className="review-count">{strings.review.progress(index + 1, session.length)}</span>
      </header>

      <UnsavedNotice queue={queue} />

      <div className="review-slot">
        <ReviewCard key={index} word={word} settings={data.settings} revealed={revealed} onReveal={reveal} />
      </div>

      {undoBar}

      {reshown ? (
        <ReturnButtons lapses={lapses} onKeep={onKeep} onHide={onHide} hidden={!revealed} />
      ) : (
        <RatingButtons word={word} onRate={onRate} hidden={!revealed} />
      )}
      {hint && <HintBubble target="rating" placement="above" text={hint === 'review-rating' ? strings.hints.reviewRating : strings.hints.reviewSpacing} onDismiss={closeHint} />}
    </main>
  )
}

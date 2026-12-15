import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { FirstBatchDone } from '../components/FirstBatchDone'
import { ScreenHeader } from '../components/ScreenHeader'
import { UnsavedNotice } from '../components/UnsavedNotice'
import { SwipeGhost } from '../components/SwipeGhost'
import { WordCard } from '../components/WordCard'
import { headword } from '../data/headword'
import { hasProgress } from '../data/hints'
import { reportFor, type FeedbackReport, type SendResult } from '../data/feedback'
import { learnedToday } from '../data/daily'
import { firstOfferTime, shownTime } from '../data/firstReminder'
import type { Funnel } from '../data/funnel'
import { batchPracticeAvailable, buildBatchRounds, type MatchGroup } from '../data/practice'
import { offerOutcome, reminderOfferAnsweredPatch, reminderOfferShownPatch, shouldOfferReminder } from '../data/reminderOffer'
import { saveSetting } from '../data/settingsActions'
import { addCustomWord } from '../data/customWords'
import { valuesOfPhrase, type Topic } from '../data/topics'
import { UNDO_WINDOW_MS, createBatchKeeper, learnPhase, markKnown, selectLearnBatch, suggestsPlacement, undoKnown, type BatchKeeper } from '../data/learn'
import type { MetricsRecorder } from '../data/metrics'
import type { UserData } from '../data/useUserData'
import type { Word } from '../data/types'
import { wordKey } from '../data/words'
import type { QueueTicket, WriteQueue } from '../data/writeQueue'
import { haptic } from '../lib/telegram'
import type { ReviewLog } from '../data/reviewLog'
import type { RemindersControl } from '../lib/useReminders'
import { useVerticalSwipesOff } from '../lib/useVerticalSwipesOff'
import { arrivalOf, type Arrival, type ExitPlan } from '../lib/swipe'
import { useSwipe } from '../lib/useSwipe'
import { strings } from '../strings'
import { FeedbackScreen } from './Feedback'
import { MatchingScreen } from './Matching'

interface LearnScreenProps {
  data: UserData
  queue: WriteQueue
  metrics: (Pick<MetricsRecorder, 'markActiveToday'> & Partial<Pick<MetricsRecorder, 'noteLearnCardsSeen'>>) | null
  /** The daily reminder (App owns it). Without it the end screen makes no offer. */
  reminders?: RemindersControl
  /** The review log (App makes it once the user is signed in). Without it nothing is logged. */
  reviewLog?: ReviewLog | null
  /** Sends a note to the author (App makes it only for a signed-in user). Without it the card has no "Report a problem" and nothing else changes. */
  sendReport?: ((report: FeedbackReport) => Promise<SendResult>) | null
  onHome: () => void
  onReview: () => void
  /** Opens the placement test. When it is passed, a person who hides three of the first five cards, or five of the batch, is offered it (the test again, if they have taken it). Without it Learn offers nothing of the kind. */
  onPlacement?: () => void
  /** Only passed where Telegram's native BackButton isn't available. */
  onBack?: () => void
  /** Lets the screen take the back press first (Telegram's BackButton) while the batch is being practised: Back then returns to the end screen. */
  registerBack?: (handler: (() => boolean) | null) => void
  /** The topics, where the topic_sets flag is on and the file has been read: half of each batch then comes from them by the person's mix (see data/topicMix.ts). */
  topics?: readonly Topic[] | null
  /** Counts how far a new person gets (data/funnel.ts). */
  funnel?: Funnel | null
}

export function LearnScreen({ data, queue, metrics, reminders, reviewLog, sendReport, onHome, onReview, onPlacement, onBack, registerBack, topics = null, funnel }: LearnScreenProps) {
  useVerticalSwipesOff() // the card scrolls inside itself: keep Telegram's swipe-down-to-minimize out of the way
  const [batch, setBatch] = useState(() => selectLearnBatch(data.words, data.settings, new Date(), topics))
  // The first batch a person ever learns (no word has been through Learn when it starts): its hint under the cards is made more visible and its end screen says why the words return (see data/hints.ts). Decided when the batch starts, as the words it teaches count the moment they are reached.
  const [firstBatch, setFirstBatch] = useState(() => !hasProgress(data.words))
  // The keeper counts the batch as it is read: a word is learned the moment its card is reached (see createBatchKeeper), not when "Finish batch" is pressed. One per batch.
  const keeper = useRef<BatchKeeper | null>(null)
  const knownDeps = { queue, applyHidden: data.applyHidden, applyFavorite: data.applyFavorite }

  // The review log: a batch is one sitting, so it has a session id of its own (a new batch gets a new one).
  const [sessionId, setSessionId] = useState(() => reviewLog?.startSession() ?? null)

  const [index, setIndex] = useState(0)
  const [direction, setDirection] = useState<'next' | 'prev'>('next')
  // The batch's place in the write queue, once "Finish batch" was pressed. The screen is done at that moment: it does not wait for the network.
  const [ticket, setTicket] = useState<QueueTicket | null>(null)
  // The end screen's offer: Matching on the words of the batch just learned. The rounds, while it is on screen; null otherwise. Practising keeps the batch,
  // the ticket and everything else of this screen as they are, so leaving it, finished or not, is the end screen as it was.
  const [practising, setPracticing] = useState<readonly MatchGroup[] | null>(null)
  const exitPractice = useCallback(() => {
    setPracticing(null)
    window.scrollTo(0, 0)
  }, [])
  useEffect(() => {
    if (!registerBack || !practising) return
    registerBack(() => {
      exitPractice()
      return true
    })
    return () => registerBack(null)
  }, [registerBack, practising, exitPractice])

  // A report about the word on the card. The form is drawn over the card (which stays mounted, hidden), so the batch, the place in it and the marks are as they
  // were when it closes; the word it names is what the person is looking at (reportFor), the same hand-over as the word's detail screen. `reportedKey` is the
  // word it has just gone for, for the line under the control.
  const [reporting, setReporting] = useState<{ shown: string; named: string; key: string } | null>(null)
  const [reportedKey, setReportedKey] = useState<string | null>(null)
  const closeReport = useCallback(() => setReporting(null), [])

  const words = batch.words
  const lastIndex = words.length - 1
  const phase = words.length === 0 ? 'done' : learnPhase(ticket)
  const reading = phase === 'reading'

  // "Guess the translation first": the cards opened in this batch (by word, so going back finds them open), and the one just opened, which fades its answer in.
  // A card that is still closed cannot be left forwards, and its word is not counted: the person has not seen what it means.
  const guessing = data.settings.guessFirst
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set())
  const [opening, setOpening] = useState<string | null>(null)
  const isOpen = (word: Word) => !guessing || opened.has(wordKey(word.esWord))
  const open = Boolean(words[index]) && isOpen(words[index])
  const cardArea = useRef<HTMLDivElement>(null)
  const reveal = () => {
    if (!reading || reporting || !words[index] || open) return
    haptic('select')
    const key = wordKey(words[index].esWord)
    setOpened((keys) => new Set(keys).add(key))
    setOpening(key)
  }
  // On a long card the word's translation lands below the fold: the card moves up just enough to show it.
  useEffect(() => {
    if (!opening) return
    const card = cardArea.current?.querySelector<HTMLElement>('.word-card.is-opening')
    const answer = card?.querySelector<HTMLElement>('.wc-translations')
    if (!card || !answer) return
    const hidden = answer.getBoundingClientRect().bottom - card.getBoundingClientRect().bottom
    if (hidden > 0) card.scrollBy({ top: hidden + 16, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [opening])

  const lastPhase = useRef(phase)
  useEffect(() => {
    if (lastPhase.current === phase) return
    lastPhase.current = phase
    if (phase === 'done') haptic('success')
  }, [phase])

  // How the card in front arrives after a swipe: from where the leaving card would be one strip-length away (see arrivalOf).
  const [arrival, setArrival] = useState<Arrival | null>(null)

  // The "hidden" bar with its Undo: offered for the latest hide only, until UNDO_WINDOW_MS has passed or the batch is finished. Moving to another card does not take it
  // away (a person who hid a word by mistake notices a card later); a newer hide replaces it. The number says which hide it is (a second hide restarts the window); null is
  // no offer. The hides themselves stay recorded until the batch is finished.
  const [undoOffer, setUndoOffer] = useState<number | null>(null)
  const offers = useRef(0)
  useEffect(() => {
    if (undoOffer === null) return
    const timer = setTimeout(() => setUndoOffer(null), UNDO_WINDOW_MS)
    return () => clearTimeout(timer)
  }, [undoOffer])

  const go = (delta: 1 | -1, plan?: ExitPlan) => {
    const next = index + delta
    if (!reading || reporting || next < 0 || next > lastIndex || (delta > 0 && !open)) return // with the form open the arrow keys belong to its text box, not to the cards behind it
    setDirection(delta > 0 ? 'next' : 'prev')
    setArrival(plan ? arrivalOf(plan) : null)
    setIndex(next)
    setOpening(null)
    haptic('select')
  }

  const goRef = useRef(go)
  useEffect(() => {
    goRef.current = go
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goRef.current(1)
      else if (e.key === 'ArrowLeft') goRef.current(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // A committed swipe: the card that was let go keeps travelling (SwipeGhost) while the next one arrives.
  const [leaving, setLeaving] = useState<{ id: number; index: number; plan: ExitPlan } | null>(null)
  const leaveCount = useRef(0)
  const clearLeaving = useCallback(() => setLeaving(null), [])
  const commit = (delta: 1 | -1, plan: ExitPlan) => {
    const next = index + delta
    if (!reading || next < 0 || next > lastIndex || (delta > 0 && !open)) return
    setLeaving({ id: ++leaveCount.current, index, plan })
    go(delta, plan)
  }

  const swipe = useSwipe({
    onNext: (plan) => commit(1, plan),
    onPrevious: (plan) => commit(-1, plan),
    onTap: reveal,
    canNext: index < lastIndex && open,
    canPrevious: index > 0,
    enabled: reading && reporting === null,
  })

  const theKeeper = () =>
    (keeper.current ??= createBatchKeeper({
      queue,
      getSettings: data.getSettings,
      getWords: data.getWords,
      applyProgress: data.applyProgress,
      applySettings: data.applySettings,
      applyFavorite: data.applyFavorite,
      saveDraft: (phrase) =>
        addCustomWord(valuesOfPhrase(phrase), { words: data.getWords(), getSettings: data.getSettings, applySettings: data.applySettings, applyFavorite: data.applyFavorite, upsertCustomWord: data.upsertCustomWord, removeCustomWord: data.removeCustomWord, queue }, { star: false }),
      onKept: () => metrics?.markActiveToday(),
      onFinished: () => metrics?.markActiveToday(),
      ...(reviewLog ? { log: reviewLog, sessionId } : {}),
    }))

  // A card reached is a word learned: each time the card in front changes (and when Learn opens on the first), the keeper counts it, or takes back the one that was hidden
  // from the place it stood. The furthest card of the day goes to the day's row: it is what tells someone who left at card 8 from someone who never opened Learn.
  useEffect(() => {
    if (!reading || !words[index]) return
    theKeeper().reach(batch, index, open)
    funnel?.hit('learn_first_card')
    metrics?.noteLearnCardsSeen?.(index + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the card in front (index in this batch) is what it runs for; the keeper and the metrics recorder are stable for the screen's life
  }, [reading, index, batch, open])

  // "Finish batch": what is left to count is counted (nothing, when every card was reached) and the screen is done; nothing here awaits the network.
  const finish = () => {
    if (!open) return
    haptic('tap')
    setUndoOffer(null)
    setTicket(theKeeper().finish(batch))
    funnel?.hit('learn_batch_done')
  }

  // "Already know it": hidden for good (Learn, Review, practice) through the write queue; the next candidate takes its place.
  const know = () => {
    if (!reading || !words[index]) return
    haptic('select')
    const next = markKnown(batch, index, knownDeps)
    setBatch(next)
    setUndoOffer(++offers.current)
    setIndex(Math.max(0, Math.min(index, next.words.length - 1)))
  }

  const undo = () => {
    const last = batch.known[batch.known.length - 1]
    if (!reading || !last || undoOffer === null) return
    haptic('tap')
    setUndoOffer(null) // one Undo for the latest mark: the one before it is not offered afterwards
    setBatch(undoKnown(batch, knownDeps))
    setIndex(Math.min(last.index, batch.words.length))
  }

  const startNextBatch = () => {
    haptic('tap')
    setUndoOffer(null)
    setBatch(selectLearnBatch(data.words, data.settings, new Date(), topics))
    setFirstBatch(false)
    keeper.current = null
    setSessionId(reviewLog?.startSession() ?? null)
    setTicket(null)
    setOpened(new Set())
    setOpening(null)
    setIndex(0)
    setDirection('next')
    setArrival(null)
  }

  const batchKeys = useMemo(() => new Set(words.map((w) => wordKey(w.esWord))), [words])
  const practicable = phase === 'done' && ticket !== null && batchPracticeAvailable(data.words, batchKeys, data.settings)
  const practise = () => {
    haptic('tap')
    setPracticing(buildBatchRounds(data.words, batchKeys, data.settings))
    window.scrollTo(0, 0)
  }

  if (phase === 'done') {
    // The end screen stays mounted under the practice (hidden), so that coming back to it finds it as it was left: the one-time reminder offer included.
    return (
      <>
        {practising && <MatchingScreen data={data} queue={queue} metrics={metrics} reviewLog={reviewLog} onHome={onHome} onBack={onBack && exitPractice} practice={{ rounds: practising, onFinish: exitPractice }} />}
        <main className="screen" hidden={practising !== null}>
          {/* the first lesson's end screen has a title of its own; the bar stays only where it carries the way back */}
          {(!(ticket !== null && firstBatch && words.length > 0) || onBack) && <ScreenHeader title={strings.learn.title} onBack={onBack} />}
          <PostBatch
            data={data}
            queue={queue}
            reminders={reminders}
            completed={ticket !== null}
            learned={words}
            funnel={funnel}
            firstBatch={firstBatch}
            onPractise={practicable ? practise : null}
            onNextBatch={startNextBatch}
            onReview={onReview}
            onHome={onHome}
          />
        </main>
      </>
    )
  }

  const onLastCard = index >= lastIndex
  const progress = ((index + 1) / words.length) * 100

  const card = words[index]
  const canReport = reading && Boolean(sendReport) && !card.isCustom // a word the user typed in is edited, not reported (as on the detail screen)
  const openReport = () => {
    const { shown, named } = reportFor(card)
    haptic('tap')
    setReporting({ shown, named, key: wordKey(card.esWord) })
    window.scrollTo(0, 0)
  }

  return (
    <>
      {reporting && sendReport && (
        <FeedbackScreen
          kind="word"
          esWord={reporting.named}
          shownWord={reporting.shown}
          from="learn" // the place goes with the report (the kind stays 'word': it is about a word)
          send={sendReport}
          onSent={() => {
            setReportedKey(reporting.key)
            setReporting(null)
          }}
          onClose={closeReport}
          registerBack={registerBack}
          onBack={onBack}
        />
      )}
      <main className="screen fill" hidden={reporting !== null}>
        <ScreenHeader title={strings.learn.title} onBack={onBack} />

        {/* the first card of a batch; it gives way to the undo bar and the placement suggestion, which with it would squeeze the card on a narrow phone */}
        {index === 0 && undoOffer === null && !(onPlacement && suggestsPlacement(batch)) && <p className="learn-stage">{strings.learn.stageOne}</p>}

        <div className="learn-progress">
          <span>{strings.learn.wordNofM(index + 1, words.length)}</span>
          <div className="bar" role="progressbar" aria-valuemin={1} aria-valuemax={words.length} aria-valuenow={index + 1}>
            <div className="bar-fill" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="swipe-area" ref={cardArea} {...swipe.handlers}>
          <div className="swipe-stage">
            <div className="swipe-layer" style={swipe.layerStyle}>
              <div
                key={`${index}:${words[index].esWord}`}
                className={arrival ? 'card-enter card-arrive' : `card-enter card-enter-${direction}`}
                style={arrival ? ({ '--arrive-from': `${arrival.from}px`, '--arrive-ms': `${arrival.duration}ms` } as CSSProperties) : undefined}
              >
                <WordCard word={words[index]} settings={data.settings} concealed={open ? undefined : { onReveal: reveal }} opening={opening === wordKey(words[index].esWord)} />
              </div>
            </div>
            {leaving && (
              <SwipeGhost key={leaving.id} plan={leaving.plan} onDone={clearLeaving}>
                <WordCard word={words[leaving.index]} settings={data.settings} concealed={isOpen(words[leaving.index]) ? undefined : { onReveal: () => {} }} />
              </SwipeGhost>
            )}
          </div>
        </div>

        {reading && undoOffer !== null && batch.known.length > 0 && (
          <div className="learn-undo" role="status">
            <span>{strings.learn.wordHidden(headword(batch.known[batch.known.length - 1].word).text)}</span>
            <button type="button" className="link-btn" onClick={undo}>
              {strings.learn.undo}
            </button>
          </div>
        )}

        {reading && onPlacement && suggestsPlacement(batch) && (
          <button type="button" className="learn-nudge" onClick={onPlacement}>
            {data.settings.startRank === null ? strings.learn.placementNudge : strings.learn.placementNudgeRetake}
          </button>
        )}

        {reading && (
          <div className="learn-known">
            <button type="button" className="known-btn" onClick={know}>
              {strings.learn.hideWord}
            </button>
          </div>
        )}

        {canReport && (
          <div className="learn-report">
            <button type="button" className="known-btn" onClick={openReport}>
              {strings.feedback.reportWord}
            </button>
            {reportedKey === wordKey(card.esWord) && (
              <p className="detail-note" role="status">
                {strings.feedback.sent}
              </p>
            )}
          </div>
        )}

        <div className="learn-nav">
          <button type="button" className="btn btn-icon" aria-label={strings.learn.previous} disabled={!reading || index === 0} onClick={() => go(-1)}>
            ‹
          </button>
          {/* guessing: when a word counts is said on the first card of a batch only; the line keeps its place so that the arrows stay where they are */}
          <span className={firstBatch ? 'hint hint-first' : 'hint'}>{!guessing ? strings.learn.swipeHint : index === 0 ? strings.learn.guessHint : ''}</span>
          <button type="button" className="btn btn-icon" aria-label={strings.learn.next} disabled={!reading || onLastCard || !open} onClick={() => go(1)}>
            ›
          </button>
        </div>

        {onLastCard && (
          <div className="learn-finish">
            <button type="button" className="btn btn-primary" disabled={!open} onClick={finish}>
              {strings.learn.finishBatch}
            </button>
          </div>
        )}
      </main>
    </>
  )
}

function PostBatch({
  data,
  queue,
  reminders,
  funnel,
  completed,
  learned,
  firstBatch,
  onPractise,
  onNextBatch,
  onReview,
  onHome,
}: {
  data: UserData
  queue: WriteQueue
  reminders: RemindersControl | undefined
  funnel: Funnel | null | undefined
  /** A batch was finished on this screen (as opposed to an end screen reached because there was nothing to learn). */
  completed: boolean
  /** The words of the batch just finished. */
  learned: readonly Word[]
  /** The batch just finished was the first one the person ever learned: the paragraph under the title says why the words come back in Review. */
  firstBatch: boolean
  /** The offer to practise the batch just learned; null when Matching cannot run on it (or no batch was learned here). */
  onPractise: (() => void) | null
  onNextBatch: () => void
  onReview: () => void
  onHome: () => void
}) {
  const { stats, settings } = data

  // The offer to turn on the daily reminder: at the end of a finished session, only if the reminder is known to be off, until it is answered and at most three times (data/reminderOffer.ts).
  // It is decided ONCE, here, when the end screen appears, because it counts itself as shown the moment it does (below), and that must not end it on this screen.
  // 'yes' and 'no' are the answers: the card is replaced by one line that says what happened and where the switch is, and stays until the person leaves.
  const [offer, setOffer] = useState<'open' | 'asking' | 'yes' | 'no' | 'closed'>(() => (shouldOfferReminder({ completed, settings, reminder: reminders }) ? 'open' : 'closed'))
  const shownBefore = useRef(settings.reminderOfferShows)
  const recorded = useRef(false)
  useEffect(() => {
    // Counted as shown now, through the write queue (nothing here waits for it), whatever the user does next: leaving without an answer leaves the offer to the next session, up to three.
    if (offer === 'closed' || recorded.current) return
    recorded.current = true
    saveSetting(reminderOfferShownPatch(shownBefore.current + 1), { applySettings: data.applySettings, queue })
    funnel?.hit('offer_shown')
  }, [offer, data.applySettings, queue, funnel])
  // The end of the first lesson is a screen of its own (components/FirstBatchDone.tsx): the question stands alone there, and its time is the time of this lesson.
  const first = completed && firstBatch && learned.length > 0
  const [offerTime] = useState(() => firstOfferTime(new Date()))
  const [askedTime, setAskedTime] = useState(offerTime)
  // An answer, yes or no, ends the offer for good.
  const answered = () => saveSetting(reminderOfferAnsweredPatch(), { applySettings: data.applySettings, queue })
  const remindMe = async (time?: string, chosen = false) => {
    if (!reminders || offer !== 'open') return
    haptic('tap')
    setOffer('asking')
    answered()
    funnel?.hit(chosen ? 'offer_time' : 'offer_yes')
    if (time) setAskedTime(time)
    await reminders.set(true, time ? [time] : undefined) // the Settings toggle's own path: Telegram's permission first, then the row with the time zone (and the time, where one was offered)
    setOffer('yes') // granted, refused or failed alike: the line below says which, from the control's own state
  }
  const noThanks = () => {
    if (offer !== 'open') return
    haptic('select')
    answered()
    funnel?.hit('offer_no')
    setOffer('no')
  }
  // What the answer led to. A refusal or a failed save says what Settings says; otherwise the reminder is on. A "yes" that did nothing (another change was under way) says nothing.
  const outcome = offer === 'yes' || offer === 'no' ? offerOutcome(offer, reminders) : null
  const answerLine = outcome === null ? null : { none: strings.learn.reminderOfferNone, done: first ? strings.learn.firstReminderDone(shownTime(askedTime)) : strings.learn.reminderOfferDone, declined: strings.settings.reminderDeclined, failed: strings.settings.reminderFailed }[outcome]

  let title: string
  let subtitle: string | null = null
  let why: string | null = null
  let canContinue = false

  if (stats.learnPool === 0) {
    title = strings.learn.poolEmptyTitle
    subtitle = strings.learn.poolEmptySubtitle
  } else if (stats.remainingToday === 0) {
    title = strings.learn.capReachedTitle
    subtitle = strings.learn.capReachedSubtitle
    why = strings.learn.capReachedWhy // the reason the words stop: without it the limit reads as the app holding words back
  } else {
    title = strings.learn.newWordsToday(learnedToday(settings, new Date()), settings.dailyNewWordLimit)
    canContinue = true
  }

  if (completed && firstBatch) why = strings.learn.firstBatchWhy // replaces the paragraph about the daily limit (which is for the second time round), in the same place and type

  const canReview = stats.reviewDue > 0
  // Exactly one primary button: the first action offered. After the first lesson that is Home, where the tour is; anywhere else it is the next thing to study.
  const secondary = (primary: boolean) => (primary ? 'btn btn-primary' : 'btn btn-secondary')
  const home = (
    <button type="button" className={secondary(first || (!canContinue && !canReview))} onClick={onHome}>
      {strings.common.backToHome}
    </button>
  )

  // on the first lesson's screen the other ways on wait for the answer (not for Telegram: while its question is up they are there)
  const waiting = first && offer === 'open'
  // on the first lesson's screen it is the foot of the words' card; anywhere else it stands by itself, above the buttons
  const practice = !waiting && onPractise && (
    <section className="practice-offer" aria-label={strings.learn.practiceButton}>
      <p>{strings.learn.practiceLine}</p>
      <button type="button" className="btn btn-secondary" onClick={onPractise}>
        {strings.learn.practiceButton}
      </button>
      <p className="practice-offer-note">{strings.learn.practiceNote}</p>
    </section>
  )

  return (
    <section className="post-batch">
      <UnsavedNotice queue={queue} />
      {first ? (
        <FirstBatchDone
          words={learned}
          settings={settings}
          offer={offer === 'open' || offer === 'asking' ? offer : 'none'}
          time={offerTime}
          onYes={(time, chosen) => void remindMe(time, chosen)}
          onNo={noThanks}
          answer={answerLine}
          practice={practice || null}
          // where no question is asked (the reminder is on already, or cannot be offered), the screen still says why the words come back
          why={offer === 'closed' ? why : null}
        />
      ) : (
        <>
          <h2>{title}</h2>
          {subtitle && <p className="subtitle">{subtitle}</p>}
          {why && <p className="post-batch-why">{why}</p>}
        </>
      )}
      {!first && practice}
      {!waiting && (
      <div className="post-batch-actions">
        {first && home}
        {canContinue && (
          <button type="button" className={secondary(!first)} onClick={onNextBatch}>
            {strings.learn.learnNextBatch}
          </button>
        )}
        {canReview && (
          <button type="button" className={secondary(!first && !canContinue)} onClick={onReview}>
            {strings.learn.reviewDueWords(stats.reviewDue)}
          </button>
        )}
        {!first && home}
      </div>
      )}
      {!first && (offer === 'open' || offer === 'asking') && (
        <section className="reminder-offer" aria-labelledby="reminder-offer-text">
          <p id="reminder-offer-text">{strings.learn.reminderOffer}</p>
          <div className="reminder-offer-actions">
            <button type="button" className="btn btn-secondary" disabled={offer === 'asking'} onClick={() => void remindMe()}>
              {strings.learn.reminderOfferYes}
            </button>
            <button type="button" className="btn btn-secondary" disabled={offer === 'asking'} onClick={noThanks}>
              {strings.learn.reminderOfferNo}
            </button>
          </div>
        </section>
      )}
      {!first && answerLine && (
        <p className="reminder-offer-answer" role="status">
          {answerLine}
        </p>
      )}
    </section>
  )
}

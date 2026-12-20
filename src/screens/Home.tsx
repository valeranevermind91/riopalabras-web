import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { BotCard } from '../components/BotCard'
import { HintBubble } from '../components/HintBubble'
import { Tour } from '../components/Tour'
import { UnsavedNotice } from '../components/UnsavedNotice'
import { TopicsCard, TopicsStatusRow } from './Topics'
import { Notice } from '../components/Notice'
import { ScreenHeader } from '../components/ScreenHeader'
import type { MetricsRecorder } from '../data/metrics'
import { PRACTICE_MIN_WORDS, batchPracticeAvailable, clozeEligibleCount, matchingEligibleCount } from '../data/practice'
import { REVIEW_SESSION_SIZE, reviewPortion } from '../data/review'
import { computeStats, type Stats } from '../data/stats'
import { homeAdvice, primaryTile, type HomeAdvice } from '../data/advice'
import { cardsToday, learnedToday, streakCards, streakCountedToday } from '../data/daily'
import { learnedTodayKeys, tomorrowPreview } from '../data/dayEnd'
import { WHATS_NEW, hasUnreadNews, type NewsEntry } from '../data/whatsNew'
import { useNews } from '../lib/useNews'
import { wordKey } from '../data/words'
import { waitingStars } from '../data/starred'
import { TOUR_FLAGS, botCardShown, hintSeenPatch, homeHint, topicsCardShown, type HomeHint } from '../data/hints'
import { saveSetting } from '../data/settingsActions'
import { activityDots, countedDays } from '../data/streakDots'
import type { Word } from '../data/types'
import type { DataState, UserData } from '../data/useUserData'
import { wordOfTheDay, type WordOfTheDay } from '../data/wordOfDay'
import type { WriteQueue } from '../data/writeQueue'
import type { AuthState } from '../lib/auth'
import { botLink } from '../lib/botLink'
import { openInTelegram } from '../lib/links'
import { haptic } from '../lib/telegram'
import { useDueClock } from '../lib/useDueClock'
import { strings } from '../strings'

interface HomeScreenProps {
  auth: AuthState
  data: DataState
  onLearn: () => void
  onReview: () => void
  onMatching: () => void
  onCloze: () => void
  /** At the end of the day, Matching and Cloze on the words learned today (App builds the rounds / the scope). Without them the tiles open the usual practice. */
  onMatchingToday?: () => void
  onClozeToday?: () => void
  /** Opens a word's full card (the word of the day row). */
  onOpenWord?: (word: Word) => void
  /** Opens the Words screen. */
  onWords?: () => void
  /** Opens the topics (words and phrases by situation); only given where the topic_sets flag is on, and without it there is no row. */
  onTopics?: () => void
  /** Opens Settings (theme, daily goal, translation, About, and Debug for those allowed). */
  onSettings?: () => void
  /** The bot's address (botLink of VITE_BOT_USERNAME). Without a usable one there is no card about the bot. */
  botUrl?: string | null
  /** The "What's new" entries, for a test; the real ones otherwise. */
  news?: readonly NewsEntry[]
  queue: WriteQueue | null
  metrics: Pick<MetricsRecorder, 'captureStartOfDaySnapshotIfNeeded'> & Partial<Pick<MetricsRecorder, 'today'>> | null
  /** Dates with activity in the last days, read from the server (user_daily_metrics); null hides the dots. */
  activity?: ReadonlySet<string> | null
  /** "Now", injectable so the word of the day and the dots are testable. */
  now?: Date
  /** "Show hints again" was pressed in Settings: Home gives the tour (whatever the progress), and says when it is over. */
  replayTour?: boolean
  onTourEnd?: () => void
}

export function HomeScreen({ auth, data, onLearn, onReview, onMatching, onCloze, onMatchingToday, onClozeToday, onWords, onTopics, onSettings, botUrl = botLink(import.meta.env.VITE_BOT_USERNAME), news: allNews = WHATS_NEW, onOpenWord, queue, metrics, activity = null, now: nowProp, replayTour = false, onTourEnd }: HomeScreenProps) {
  const news = useNews(allNews)
  // The time the counts are taken at: when Home is shown (it remounts on navigation), so "due" and "today" are never stale. A word rated Again is
  // due in ten minutes and the Review count does not hold it until then (Review would not hand it out): so that the number does not stay as it
  // was while Home stays open, the counts are taken again the moment the next such word comes due, and when the app comes back to the foreground
  // (a Mini App left open overnight would otherwise keep yesterday's date, and with it yesterday's word of the day and yesterday's counts).
  // The same clock the Review end screen counts from (useDueClock).
  const { asOf } = useDueClock(data.status === 'ready' ? data.data.words : null, { timed: !nowProp })
  const at = nowProp ?? asOf
  const stats = useMemo(() => (data.status === 'ready' ? computeStats(data.data.words, data.data.settings, at) : null), [data, at])

  // How many words each practice exercise can use, and today's word.
  const extras = useMemo(() => {
    if (data.status !== 'ready') return null
    return {
      matching: matchingEligibleCount(data.data.words, data.data.settings),
      cloze: clozeEligibleCount(data.data.words),
    }
  }, [data])
  // Today's word, for the date Home was last taken at (see asOf above), so it moves on when the app returns on a new day.
  const wotd = useMemo(() => (data.status === 'ready' ? wordOfTheDay(data.data.words, data.data.settings, at) : null), [data, at])

  // The start-of-day snapshot (due / pool / limit), captured the first time Home shows each day; a no-op after that.
  useEffect(() => {
    if (stats && metrics) {
      metrics.captureStartOfDaySnapshotIfNeeded({ reviewDue: stats.reviewDue, learnPool: stats.learnPool, dailyLimit: stats.dailyLimit })
    }
  }, [stats, metrics])

  const advice = stats ? homeAdvice({ reviewDue: stats.reviewDue, learnPool: stats.learnPool, remainingToday: stats.remainingToday }) : null
  // The end of the day (src/data/dayEnd.ts): once today's new words are done, Home says what was done and what tomorrow brings, and the practice on today's words is the one
  // thing left to do. Nothing is offered that is not due, and nothing past the goal. Only worked out in that state, and only when some new words were learned today.
  const day = useMemo(() => {
    if (advice !== 'allDoneToday' || data.status !== 'ready') return null
    const { words, settings } = data.data
    const learned = learnedToday(settings, at)
    if (learned === 0) return null
    const keys = learnedTodayKeys(words, at)
    return {
      learned,
      tomorrow: tomorrowPreview(words, settings, at),
      matching: keys.size > 0 && batchPracticeAvailable(words, keys, settings),
      cloze: keys.size > 0 && clozeEligibleCount(words.filter((w) => keys.has(wordKey(w.esWord)))) >= PRACTICE_MIN_WORDS,
    }
  }, [advice, data, at])
  const practiceNow = day !== null && (day.matching || (extras?.matching ?? 0) >= PRACTICE_MIN_WORDS)
  // The practice panel (Matching and Cloze) over the dock under the tiles: open or closed, in memory only. It closes by itself when neither exercise can run.
  const [panelOpen, setPanelOpen] = useState(false)
  const panelId = useId()
  const practiceTile = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const modes = extras ? buildModes(extras, { onMatching, onCloze, onMatchingToday, onClozeToday }, day) : []
  const tiles = extras && stats ? buildTiles(stats, modes, { onLearn, onReview, onPractice: () => setPanelOpen((open) => !open) }, advice ? primaryTile(advice, practiceNow) : null) : []
  const open = panelOpen && modes.some((m) => !m.disabled)
  useEffect(() => {
    if (!open) return
    // a tap anywhere else closes it (and still does what it was for: the tile pressed is not swallowed), and so does Escape, which hands the focus back to the tile
    const away = (e: PointerEvent) => {
      const target = e.target as Node
      if (!panel.current?.contains(target) && !practiceTile.current?.contains(target)) setPanelOpen(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setPanelOpen(false)
      practiceTile.current?.focus()
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  const now = nowProp ?? new Date()
  const queued = data.status === 'ready' ? waitingStars(data.data.words).length : 0

  // The one hint Home shows, decided once, when the data is first there (marking a hint seen changes the settings, and that must not end it): the tour for a person who has not started
  // learning, a bubble on the Word of the day for one who has (data/hints.ts). Nothing without a write queue: what was shown could not be remembered.
  const [hint, setHint] = useState<HomeHint | null | undefined>(undefined)
  useEffect(() => {
    if (hint !== undefined || data.status !== 'ready' || !queue) return
    // a frame after the first paint: the tiles and rows it points at are on the screen by then
    const frame = requestAnimationFrame(() => setHint(homeHint({ words: data.data.words, settings: data.data.settings, replay: replayTour, topicsRow: onTopics !== undefined && !topicsCardShown(data.data.settings) })))
    return () => cancelAnimationFrame(frame)
  }, [hint, data, queue, replayTour, onTopics])
  const markSeen = (...ids: Parameters<typeof hintSeenPatch>[1][]) => {
    if (data.status !== 'ready' || !queue) return
    const patch = hintSeenPatch(data.data.getSettings(), ...ids)
    if (patch) saveSetting(patch, { applySettings: data.data.applySettings, queue })
  }
  const wotdBubbleShown = useCallback(() => markSeen('home-wotd'), [data, queue]) // eslint-disable-line react-hooks/exhaustive-deps -- markSeen reads the latest settings itself
  const closeWotdBubble = useCallback(() => setHint(null), [])
  // The card that asks people to set up their topics shows until it is closed or opened (hint 'topics-card'); a card closed in this sitting is gone at once, before the write lands.
  const [topicsClosed, setTopicsClosed] = useState(false)
  const topicsAsk = onTopics !== undefined && !topicsClosed && data.status === 'ready' && topicsCardShown(data.data.settings)
  const closeTopicsCard = () => {
    setTopicsClosed(true)
    markSeen('topics-card')
  }
  const openTopics = () => {
    closeTopicsCard()
    onTopics?.()
  }
  // The one-time bubble on the «Your topics» row (hint 'topics': decided with the others, above); it is marked seen when it appears.
  const topicsRowShown = useCallback(() => markSeen('topics-row'), [data, queue]) // eslint-disable-line react-hooks/exhaustive-deps -- markSeen reads the latest settings itself
  // The card about the bot: it goes for good when it is closed, and when its button is pressed (the person has seen what it was for); it leaves the screen at once, the write follows.
  const [botClosed, setBotClosed] = useState(false)
  const closeBotCard = () => {
    setBotClosed(true)
    markSeen('bot-card')
  }
  const openBot = (url: string) => {
    if (!openInTelegram(url)) window.open(url, '_blank', 'noopener')
    closeBotCard()
  }
  const endTour = () => {
    setHint(null)
    markSeen(...TOUR_FLAGS)
    onTourEnd?.()
  }

  return (
    <main className="screen home">
      <ScreenHeader brand title={strings.appTitle} actions={
          (onWords || onSettings) && (
            <>
              {onWords && <WordsButton onClick={onWords} />}
              {onSettings && <SettingsButton onClick={onSettings} unread={data.status === 'ready' && hasUnreadNews(data.data.settings, now, news)} />}
            </>
          )
        }
      />

      {stats && data.status === 'ready' ? (
        <>
          <StatusRow
            streak={stats.streak}
            activity={activity}
            counted={countedDays(data.data.settings)}
            todayActive={metrics?.today?.(now)?.active === true}
            now={now}
            today={streakCountedToday(data.data.settings, now) ? null : { done: cardsToday(data.data.settings, now), needed: streakCards(data.data.settings.dailyNewWordLimit) }}
          />

          {advice === 'reviewFirst' ? (
            // the words are waiting in Review, so the line is the way there (the Review tile below is the filled one, but a line that says "waiting" is the first thing tapped)
            <button
              type="button"
              className="home-advice home-advice-link"
              onClick={() => {
                haptic('tap')
                onReview()
              }}
            >
              {adviceText(advice, stats, day)}
              <span aria-hidden="true"> →</span>
            </button>
          ) : (
            advice && <p className="home-advice">{adviceText(advice, stats, day)}</p>
          )}

          {queue && <UnsavedNotice queue={queue} />}
          {data.data.degraded.length > 0 && <DegradedNotice data={data.data} />}

          {wotd && <WordOfTheDayRow wotd={wotd} onOpen={onOpenWord} />}
          {/* The topics (only where the topic_sets flag is on): the card for people who have not set them up yet, then the row once they have. The card about the bot waits for the
              topics card: two promotions are never stacked. */}
          {onTopics && (topicsAsk ? <TopicsCard onOpen={openTopics} onClose={closeTopicsCard} /> : <TopicsStatusRow settings={data.data.settings} words={data.data.words} onOpen={onTopics} />)}
          {botUrl && !topicsAsk && botCardShown(data.data.settings) && !botClosed && <BotCard onOpen={() => openBot(botUrl)} onClose={closeBotCard} />}
          <div className="home-spacer" />

          <div className="home-actions">
            <div className="home-tiles">
              {tiles.map((tile) => (
                <button
                  key={tile.id}
                  ref={tile.id === 'practice' ? practiceTile : undefined}
                  type="button"
                  className={`tile tile-${tile.id}${tile.primary ? ' is-primary' : ''}${tile.id === 'practice' && open ? ' is-open' : ''}`}
                  data-tile={tile.id}
                  data-hint={`tile-${tile.id}`}
                  disabled={tile.disabled}
                  {...(tile.id === 'practice' ? { 'aria-expanded': open, 'aria-controls': panelId } : {})}
                  onClick={() => {
                    haptic('tap')
                    tile.onPress()
                  }}
                >
                  <span className="tile-top">
                    <svg className="tile-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      {TILE_ICONS[tile.id]}
                    </svg>
                    {!tile.disabled && tile.count !== null && <span className="tile-count">{tile.count}</span>}
                  </span>
                  <span className="tile-text">
                    <span className="tile-label">{tile.label}</span>
                    <span className="tile-sub">{tile.disabled ? tile.reason : tile.sub}</span>
                  </span>
                  {tile.id === 'learn' && queued > 0 && <span className="tile-queued">{strings.hints.queuedTile(queued)}</span>}
                </button>
              ))}
            </div>
            {/* A fixed-height dock under the tiles: today's progress in it, and the practice panel over it (the same footprint, so opening it moves nothing). */}
            <div className="home-dock">
              {stats.dailyLimit > 0 && <DockProgress done={learnedToday(data.data.settings, at)} goal={stats.dailyLimit} covered={open} />}
              <div ref={panel} id={panelId} className="home-panel" role="group" aria-label={strings.home.practicePanel} hidden={!open}>
                {modes.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    className={`mode mode-${mode.id}`}
                    data-tile={mode.id}
                    disabled={mode.disabled}
                    onClick={() => {
                      haptic('tap')
                      mode.onPress()
                    }}
                  >
                    <span className="mode-label">{mode.label}</span>
                    <span className="mode-sub">{mode.disabled ? mode.reason : mode.sub}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </>
      ) : (
        <section className="card">
          <HomeStatus auth={auth} data={data} />
        </section>
      )}

      {hint === 'tour' && <Tour onEnd={endTour} />}
      {hint === 'wotd' && <HintBubble target="wotd" placement="below" text={strings.hints.homeWotd} onDismiss={closeWotdBubble} onShown={wotdBubbleShown} />}
      {hint === 'topics' && <HintBubble target="topics" placement="above" text={strings.hints.topicsRow} onDismiss={closeWotdBubble} onShown={topicsRowShown} />}
    </main>
  )
}

/**
 * The streak and the week of dots. The number is the stored streak (streak_count with streak_last_activity_date, in the settings: the one both apps
 * write; it has no cap and does not depend on metrics rows landing). A dot has three states: empty (nothing that day), pale (some activity: user_daily_metrics
 * says so) and filled (the day counted toward the streak: it is one of the days the stored streak covers, see countedDays). So a green-looking day that did not
 * reach its bar is pale, and the number next to the dots never seems to disagree with them.
 *
 * The number is shown whenever the settings are (a 0 is a real 0); without them (`streak` null) it is left out rather than shown
 * as 0. The dots are left out while their data is not there (still loading, or the read failed), and the number stays.
 */
function StatusRow({ streak, activity, counted, todayActive, now, today }: { streak: number | null; activity: ReadonlySet<string> | null; counted: ReadonlySet<string>; todayActive: boolean; now: Date; today: { done: number; needed: number } | null }) {
  if (streak === null && !activity) return null
  const dots = activity ? activityDots(now, activity, todayActive, undefined, counted) : null
  return (
    <div className="home-status">
      <div className="streak">
        {dots && (
          <span className="streak-dots" role="img" aria-label={strings.home.streakDots(dots.filter((d) => d.active).length, dots.filter((d) => d.counted).length)}>
            {dots.map((d) => (
              <span key={d.date} className={d.today ? 'streak-day is-today' : 'streak-day'} data-date={d.date}>
                <span className={`streak-dot${d.active ? ' is-active' : ''}${d.counted ? ' is-counted' : ''}${d.today ? ' is-today' : ''}`} />
                <span className="streak-letter">{d.letter}</span>
              </span>
            ))}
          </span>
        )}
        {streak !== null && <span>{strings.home.streak(streak)}</span>}
        {/* How far today is from counting (the daily goal in cards, up to 10; see streakCards and dayPatch), as a few words, not a bar: nothing once the day counts. */}
        {streak !== null && today && <span className="streak-today">{strings.home.streakToday(today.done, today.needed)}</span>}
      </div>
    </div>
  )
}

/**
 * The word of the day: one white row under the advice card (a sun icon, the label, the word and its translation, a chevron). The whole row is the button that opens the word's page;
 * where there is nothing to open it with (no handler) it is the same row without the button and the chevron. It is not a lesson and has no action of its own: adding the word to the learning
 * queue is the word page's.
 */
function WordOfTheDayRow({ wotd, onOpen }: { wotd: WordOfTheDay; onOpen?: (word: Word) => void }) {
  const translation = wotd.translations.join(' · ')
  const aria = strings.home.wotdAria(wotd.headword, translation)
  const content = (
    <>
      <span className="wotd-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
        </svg>
      </span>
      <span className="wotd-body">
        <span className="wotd-label">{strings.home.wotdTitle}</span>
        <span className="wotd-line">
          <span className="wotd-word">{wotd.headword}</span>
          {translation && <span className="wotd-translation">{translation}</span>}
        </span>
      </span>
      {onOpen && (
        <svg className="wotd-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      )}
    </>
  )
  return onOpen ? (
    <button type="button" className="wotd" aria-label={aria} data-hint="wotd" onClick={() => onOpen(wotd.word)}>
      {content}
    </button>
  ) : (
    <div className="wotd" aria-label={aria} data-hint="wotd">
      {content}
    </div>
  )
}

/** One quiet line in the dock: the new words learned today against the daily goal (not the cards of the status row, which count every mode). Not tappable. Nothing at a goal of 0. */
function DockProgress({ done, goal, covered }: { done: number; goal: number; covered: boolean }) {
  const reached = done >= goal
  return (
    <p className={reached ? 'home-progress is-reached' : 'home-progress'} aria-hidden={covered || undefined}>
      {reached ? strings.home.progressReached(goal, goal) : strings.home.progress(done, goal)}
    </p>
  )
}

export type TileId = 'learn' | 'review' | 'practice'
type ModeId = 'matching' | 'cloze'

/** What Home knows at the end of the day: today's new words, what tomorrow brings, and whether Matching / Cloze can run on today's words. */
interface DayEnd {
  learned: number
  tomorrow: { reviews: number; fresh: number }
  matching: boolean
  cloze: boolean
}

interface Mode {
  id: ModeId
  label: string
  /** The line under the label (English: the Spanish word; Russian: a short Russian line). */
  sub: string
  disabled: boolean
  /** Why a disabled button is disabled, shown in place of the Spanish word. */
  reason: string
  onPress: () => void
}

interface Tile {
  id: TileId
  label: string
  /** The line under the label: what the tile is for. */
  sub: string
  /** Learn and Review show a count; Practice does not. */
  count: number | null
  disabled: boolean
  /** Why a disabled tile is disabled, shown in place of the Spanish word. */
  reason: string
  /** The one tile the advice points at: drawn filled, where the others are soft. */
  primary: boolean
  onPress: () => void
}

/** The line of advice, with the numbers it needs: how many are due (up to one session's worth; past that, this session's portion out of the whole), and how many new words a batch would offer. */
function adviceText(advice: HomeAdvice, stats: Stats, day: DayEnd | null): string {
  const t = strings.home.advice
  switch (advice) {
    case 'reviewFirst':
      return t.reviewFirst(stats.reviewDue, REVIEW_SESSION_SIZE)
    case 'learnNew':
      return t.learnNew(stats.newToLearn)
    case 'allDoneToday':
      // what was done and what comes next, and a pointer to the practice when today's words can be practised; the plain line when nothing new was learned today (the goal is 0)
      return day ? [t.doneToday(day.learned, day.tomorrow.reviews, day.tomorrow.fresh), day.matching || day.cloze ? t.practiceToday : null].filter(Boolean).join(' ') : t.allDoneToday
    case 'poolEmpty':
      return t.poolEmpty
    case 'allClear':
      return t.allClear
  }
}

/** The two exercises in the practice panel, Matching then Cloze (a third slot is kept free). */
function buildModes(
  practice: { matching: number; cloze: number },
  on: { onMatching: () => void; onCloze: () => void; onMatchingToday?: () => void; onClozeToday?: () => void },
  day: DayEnd | null,
): Mode[] {
  const t = strings.home.tiles
  const need = strings.practice.needWords
  return [
    // at the end of the day Matching (and Cloze) open on today's words, when they can run on them; otherwise, and at any other time, the usual practice
    { id: 'matching', label: t.matching.label, sub: t.matching.sub, disabled: practice.matching < PRACTICE_MIN_WORDS, reason: need, onPress: day?.matching && on.onMatchingToday ? on.onMatchingToday : on.onMatching },
    { id: 'cloze', label: t.cloze.label, sub: t.cloze.sub, disabled: practice.cloze < PRACTICE_MIN_WORDS, reason: need, onPress: day?.cloze && on.onClozeToday ? on.onClozeToday : on.onCloze },
  ]
}

/** The three action tiles, in order: Learn, Review, Practice (which opens the panel with the exercises). Practice is disabled only when no exercise can run. */
function buildTiles(
  stats: Stats,
  modes: readonly Mode[],
  on: { onLearn: () => void; onReview: () => void; onPractice: () => void },
  primary: TileId | null,
): Tile[] {
  const t = strings.home.tiles
  return [
    {
      id: 'learn',
      label: t.learn.label,
      sub: t.learn.sub,
      count: stats.newToLearn,
      disabled: stats.newToLearn === 0,
      reason: stats.learnPool === 0 ? strings.home.learnPoolEmpty : stats.dailyLimit === 0 ? strings.home.learnGoalOff : strings.home.learnCapReached,
      primary: primary === 'learn',
      onPress: on.onLearn,
    },
    // past one session the count is the portion (what Review serves next) and the line under the label says out of how many; up to one session it is every due word, as it was
    { id: 'review', label: t.review.label, sub: stats.reviewDue > REVIEW_SESSION_SIZE ? t.reviewOf(stats.reviewDue) : t.review.sub, count: reviewPortion(stats.reviewDue), disabled: stats.reviewDue === 0, reason: strings.home.reviewNothingDue, primary: primary === 'review', onPress: on.onReview },
    { id: 'practice', label: t.practice.label, sub: t.practice.sub, count: null, disabled: modes.every((m) => m.disabled), reason: strings.practice.needWords, primary: primary === 'practice', onPress: on.onPractice },
  ]
}

const TILE_ICONS: Record<TileId, ReactNode> = {
  learn: (
    <>
      <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5z" />
      <path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5z" />
    </>
  ),
  review: (
    <>
      <path d="M20 12a8 8 0 1 1-2.6-5.9" />
      <path d="M20 4v5h-5" />
    </>
  ),
  practice: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3.5" />
    </>
  ),
}

/** Favorites / hidden words didn't load yet and are being retried in the background. */
function DegradedNotice({ data }: { data: UserData }) {
  const names = data.degraded.map((table) => strings.home.degradedTables[table] ?? table)
  return (
    <Notice actionLabel={strings.home.retryNow} onAction={data.retryDegraded}>
      {strings.home.degraded(names)}
      {data.degraded.includes('user_hidden_words') && ` ${strings.home.degradedHiddenWarning}`}
    </Notice>
  )
}

/** The way into the Words screen: a round icon button in the header, left of the gear. */
function WordsButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="icon-btn" aria-label={strings.home.wordsButton} title={strings.home.wordsButton} data-hint="words" onClick={onClick}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 6h12M8 12h12M8 18h12" />
        <path d="M4 6h.01M4 12h.01M4 18h.01" />
      </svg>
    </button>
  )
}

/** The way into Settings: a gear, the last button in the header. */
function SettingsButton({ onClick, unread }: { onClick: () => void; unread: boolean }) {
  const label = unread ? strings.home.settingsButtonNew : strings.home.settingsButton
  return (
    <button type="button" className="icon-btn" aria-label={label} title={label} onClick={onClick}>
      {unread && <span className="news-dot news-dot-corner" aria-hidden="true" />}
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
      </svg>
    </button>
  )
}

function HomeStatus({ auth, data }: { auth: AuthState; data: DataState }) {
  if (auth.status === 'error') return <p className="error">{strings.debug.signInFailed(auth.message)}</p>
  if (auth.status === 'no-telegram') return <p>{strings.common.signInPrompt}</p>
  if (auth.status === 'loading' || data.status === 'loading') return <p>{strings.common.loading}</p>
  if (data.status === 'error') {
    return (
      <>
        <p className="error">{strings.common.loadFailed(data.message)}</p>
        <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>
          {strings.common.reload}
        </button>
      </>
    )
  }
  return <p>{strings.common.loading}</p>
}

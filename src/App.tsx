import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createLocalMetricsStore, createMetricsRecorder, fetchServerMetricsRow, parseServerRow } from './data/metrics'
import { sendFeedback, type FeedbackReport } from './data/feedback'
import { settleStars } from './data/starred'
import { bindClosingConfirmation, bindPersistOnHide, bindReconnectTriggers, bindStuckRetry, retryEverything } from './data/queueTriggers'
import { createTombstoneClearer } from './data/customWords'
import { supabaseReminderStore } from './data/reminders'
import { createLearnedAtStore, createReviewLog } from './data/reviewLog'
import { createLapseReader } from './data/lapses'
import { enrichDepsFor, enrichWord } from './data/enrich'
import { createSettingsSource, mirrorPending, restoreAndFlush } from './data/startup'
import { learnedTodayKeys, todayMatchingRounds } from './data/dayEnd'
import type { MatchGroup } from './data/practice'
import { wordKey } from './data/words'
import { createViewStore } from './data/wordList'
import { useUserData } from './data/useUserData'
import { createSupabaseWriteQueue } from './data/writeQueue'
import { createAccountWatch, rememberAccount } from './lib/accountGone'
import { ensureSession, watchSessionLost, type AuthState } from './lib/auth'
import { effectiveLanguage, setLanguage, useLanguage } from './lib/language'
import { getSupabase } from './lib/supabase'
import { backTarget as backTargetFor, type FeedbackOrigin, type PlacementOrigin, type Screen, type TopicsOrigin } from './lib/nav'
import { getWebApp, nativeBackButton } from './lib/telegram'
import { themePatch, type ThemeChoice } from './lib/theme'
import { useRecentActivity } from './lib/useRecentActivity'
import { fetchFlags } from './data/featureFlags'
import { flagStore, useFlag } from './lib/featureFlags'
import { readDeepLink, withoutDeepLink } from './lib/deepLink'
import { useReminders } from './lib/useReminders'
import { useScreenScroll } from './lib/screenScroll'
import { useTheme } from './lib/useTheme'
import { DebugScreen, type TelegramInfo } from './screens/Debug'
import { HomeScreen } from './screens/Home'
import { ClozeScreen } from './screens/Cloze'
import { LearnScreen } from './screens/Learn'
import { MatchingScreen } from './screens/Matching'
import { FeedbackScreen } from './screens/Feedback'
import { SettingsScreen } from './screens/Settings'
import { AboutScreen } from './screens/About'
import { HowItWorks } from './screens/HowItWorks'
import { WhatsNewScreen } from './screens/WhatsNew'
import { PlacementScreen } from './screens/PlacementScreen'
import { Onboarding } from './screens/Onboarding'
import { needsOnboarding } from './data/onboarding'
import { hasProgress, hintSeenPatch } from './data/hints'
import { selectLearnBatch } from './data/learn'
import { saveSetting } from './data/settingsActions'
import { StartScreen } from './screens/Start'
import { createFunnel, funnelSender } from './data/funnel'
import { WordDetail } from './screens/WordDetail'
import { WordsScreen } from './screens/Words'
import type { Topic } from './data/topics'
import { Snackbar } from './components/Snackbar'
import { strings } from './strings'
import { TopicsRoute, WithTopics } from './screens/Topics'
import { NotAvailable } from './screens/NotAvailable'
import { ReviewScreen } from './screens/Review'

function readTelegramInfo(): TelegramInfo {
  const { webApp, isMock } = getWebApp()
  return {
    user: webApp.initDataUnsafe.user ?? null,
    initData: webApp.initData ?? '',
    isMock,
  }
}

function App() {
  // The interface language: everything below is drawn by this component, so it re-renders (and every string is read again) when it changes.
  useLanguage()
  const [telegram] = useState(readTelegramInfo)
  const [asyncAuth, setAuth] = useState<AuthState>({ status: 'loading' })
  const { client, error: clientError } = getSupabase()
  // True once the account held is being given up (lib/accountGone.ts): the app shows its loading screen and nothing of the old account runs.
  const [restarting, setRestarting] = useState(false)
  const auth: AuthState = !client
    ? { status: 'error', message: clientError ?? 'Supabase client unavailable' }
    : restarting
      ? { status: 'loading' }
      : asyncAuth

  // One write queue for the whole session, so ratings still being sent survive leaving Review. It exists as soon as the
  // user is known (not when their state has loaded): what a killed webview left behind is sent before that state is read.
  const userId = auth.status === 'signed-in' ? auth.userId : null
  // An account deleted on the server (lib/accountGone.ts): what this device holds for it is dropped and the app loaded afresh, which signs in through Telegram and opens the intro.
  const [account] = useState(() => createAccountWatch(() => window.location.reload(), setRestarting))
  // A lost or refused session is replaced by signing in again through the proxy (never by a different user's session).
  const recoverSession = useCallback(async () => {
    if (!client || !userId || account.leaving()) return false
    const result = await ensureSession(client, telegram.initData, telegram.user?.id ?? null, { force: true })
    if (result.status === 'error' && result.network) return 'unreachable' // no network is not a refusal
    if (result.status !== 'signed-in') return false
    if (result.userId === userId) return true
    // The same Telegram sign-in now leads to another account, so this one is gone. The session held is already the new one: it stays.
    void account.startOver(client, userId, false)
    return false
  }, [client, userId, telegram, account])
  // Asks the auth server whether this account still exists. Called where a deleted one would show: at an open that reuses a stored session, and when a save fails.
  const checkAccount = useCallback(() => {
    if (client && userId) void account.check(client, userId)
  }, [client, userId, account])
  // The loaded settings, once there are any; until then writes that need them read the server's own copy.
  const [settingsSource] = useState(createSettingsSource)
  const readSettings = settingsSource.read
  // Once custom-word deletes reached the server, their tombstones (pending_word_deletes) are cleared, as the Flutter app's sync does.
  // The in-memory settings are updated too: every later settings write sends the whole blob.
  const [tombstones] = useState(createTombstoneClearer)
  const onWordsDeleted = tombstones.clear
  const queue = useMemo(
    () => (client && userId ? createSupabaseWriteQueue(client, userId, readSettings, { recoverSession, onWordsDeleted }) : null),
    [client, userId, readSettings, recoverSession, onWordsDeleted],
  )
  // The review log (reviewLog.ts): every answer, appended through the queue above. It exists only for a signed-in user, as the queue does.
  const reviewLog = useMemo(() => (queue && userId ? createReviewLog({ enqueue: queue.enqueueLog, learnedAt: createLearnedAtStore(userId) }) : null), [queue, userId])
  const readLapses = useMemo(() => (client && userId ? createLapseReader(client, userId) : null), [client, userId])
  // Where new people stop on their first day (funnel.ts): a number per step on the server, nothing about who.
  const funnel = useMemo(() => (client && userId ? createFunnel(userId, funnelSender(client)) : null), [client, userId])
  const enrich = useMemo(() => (client ? (input: { word: string; pos: string | null }) => enrichWord(input, enrichDepsFor(client, recoverSession)) : undefined), [client, recoverSession])

  // A stored session outlives its account for up to the life of its token, and some writes would even be accepted for it: ask at every open that reuses one.
  const reused = auth.status === 'signed-in' && auth.source === 'existing'
  useEffect(() => {
    if (reused) checkAccount()
  }, [reused, checkAccount])
  // And whenever a save fails, whatever the error says: the error alone never decides it (checkAccount).
  useEffect(() => {
    account.use(queue)
    if (!queue) return
    let seen: string | null = null
    const look = () => {
      const at = queue.getStatus().lastSaveFailure?.at ?? null
      if (at === null || at === seen) return
      seen = at
      checkAccount()
    }
    look()
    return queue.subscribe(look)
  }, [queue, account, checkAccount])

  // Restore the queue saved by an earlier run and send it, and only then let the user's state load.
  const [restoredFor, setRestoredFor] = useState<string | null>(null)
  useEffect(() => {
    if (!queue || !userId) return
    let cancelled = false
    void restoreAndFlush(queue).finally(() => {
      if (!cancelled) setRestoredFor(userId)
    })
    return () => {
      cancelled = true
    }
  }, [queue, userId])
  const holdLoad = userId !== null && restoredFor !== userId

  const data = useUserData(auth, client, holdLoad)
  // The daily reminder lives here, not in Settings: the time zone on its row is kept current at every open.
  const reminderStore = useMemo(() => (client && userId ? supabaseReminderStore(client, userId) : null), [client, userId])
  const reminders = useReminders(reminderStore)
  // The reminder's row is written outside the queue.
  useEffect(() => {
    if (reminders.notice === 'failed') checkAccount()
  }, [reminders.notice, checkAccount])
  // The feature flags that are on for this person: asked once when they are known (src/lib/featureFlags.ts), all off until the answer is in or when it fails.
  useEffect(() => {
    if (client && userId) void flagStore.load(userId, () => fetchFlags(client))
    else flagStore.clear()
  }, [client, userId])
  // Topic sets (words and phrases by situation): off until the flag says otherwise, and nothing of it is drawn or fetched while it is.
  const topicsOn = useFlag('topic_sets')
  const [topicId, setTopicId] = useState<string | null>(null)
  const readyData = data.status === 'ready' ? data.data : null
  // Debug has one way in: seven taps on the version row in Settings, remembered in the account's settings (debug_unlocked), and one way out ("Lock Debug").
  const debugUnlocked = readyData?.settings.debugUnlocked ?? false
  const getSettings = readyData?.getSettings ?? null
  // The chosen language once the settings are there (until then the one this device used last); with none chosen, Telegram's.
  const storedLanguage = readyData ? readyData.settings.uiLanguage : undefined
  useEffect(() => {
    if (storedLanguage !== undefined) setLanguage(effectiveLanguage(storedLanguage))
  }, [storedLanguage])
  useEffect(() => {
    settingsSource.use(readyData?.getSettings ?? null)
    tombstones.use(readyData ? { read: readyData.getSettings, apply: readyData.applySettings } : null)
  })

  // Writes still unsent after the restore are the user's latest state: show them over the copy the server returned,
  // before the first paint of the loaded data.
  const mirroredFor = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (!queue || !readyData || !userId || mirroredFor.current === userId) return
    mirroredFor.current = userId
    mirrorPending(queue.pending(), readyData)
  }, [queue, readyData, userId])

  // Once per launch, with the data loaded and nothing degraded: the old Learn queue becomes stars (and goes), and a star that does nothing is cleared.
  // Waiting for a clean load keeps a failed favourites read from looking like "no stars".
  const settledFor = useRef<string | null>(null)
  useEffect(() => {
    if (!queue || !readyData || !userId || settledFor.current === userId || readyData.degraded.length > 0) return
    settledFor.current = userId
    settleStars({ words: readyData.words, settings: readyData.settings, applyFavorite: readyData.applyFavorite, applySettings: readyData.applySettings, queue })
  }, [queue, readyData, userId])

  const [screen, setScreenNow] = useState<Screen>('home')
  // the section of "How it works" to open at (the pronunciation memo, from the transcription hint in Settings); undefined opens at the top
  const [howSection, setHowSection] = useState<string | undefined>(undefined)
  // Home's practice on the words learned today: the rounds Matching plays, or the words Cloze is limited to. Null is the usual practice, which is what the other ways in open.
  const [todayRounds, setTodayRounds] = useState<readonly MatchGroup[] | null>(null)
  const [todayScope, setTodayScope] = useState<ReadonlySet<string> | null>(null)
  // A note to the developer: from Settings (esWord null) or about the open word. `feedbackSent` is where one has just gone from, for the line that says so;
  // it is forgotten as soon as the person goes anywhere else.
  // `esWord` is what a word report names and sends (given by the detail screen: the word on the card and the standard form after it); `shown` is what the form shows
  // the person (the word on the card only); `key` is the open word's key, for the line that says it went.
  const [feedback, setFeedback] = useState<{ esWord: string | null; shown: string | null; key: string | null }>({ esWord: null, shown: null, key: null })
  const [feedbackSent, setFeedbackSent] = useState<{ screen: 'settings' | 'about' | 'word'; key: string | null } | null>(null)
  // A general note is started from Settings' own row or from About (the way to ask for data to be deleted); Back, and the line that says it went, return there.
  const [feedbackFrom, setFeedbackFrom] = useState<FeedbackOrigin>('settings')
  // "Show hints again" in Settings: Home gives the tour once more (whatever the progress) and says when it is over.
  const [replayTour, setReplayTour] = useState(false)
  // The placement test is opened from Settings' own row or from Learn's "too easy" suggestion; Back, and finishing or skipping it, return there.
  const [placementFrom, setPlacementFrom] = useState<PlacementOrigin>('settings')
  const [topicsFrom, setTopicsFrom] = useState<TopicsOrigin>('home')
  // Saving the topic mixer returns to where it was opened from (Home or Settings), and that screen says when the change applies; the key restarts the note.
  const [topicsSaved, setTopicsSaved] = useState<number | null>(null)
  // A link into the app (the reminder's "change the time" button opens it at /?open=reminders): read once, at the start, and taken out of the address so a reload does not repeat it.
  // It is acted on when there is a signed-in account to show Settings to (and no intro waiting): Settings, scrolled to the reminders.
  const [deepLink, setDeepLink] = useState(() => {
    if (typeof window === 'undefined') return null
    const place = readDeepLink(window.location.search)
    const clean = withoutDeepLink(window.location.pathname, window.location.search, window.location.hash)
    if (clean !== null) window.history.replaceState(window.history.state, '', clean)
    return place
  })
  const [settingsAtReminders, setSettingsAtReminders] = useState(false)
  const setScreen = useCallback((to: Screen) => {
    setScreenNow(to)
    if (to !== 'settings') setSettingsAtReminders(false)
    if (to !== 'settings' && to !== 'about' && to !== 'word' && to !== 'feedback') setFeedbackSent(null)
  }, [])
  // A word's detail is opened from the word of the day (back goes Home) or from the Words list (back goes to the list).
  const [open, setOpen] = useState<{ key: string; from: 'home' | 'words' } | null>(null)
  // The Words list as it was left, so it comes back with its search, filters, segment and place while a word is open.
  const [wordsView] = useState(createViewStore)
  // Leaving a screen never asks and never waits: whatever is unsent is held by the queue (and saved on the device), not by the screen.
  const go = useCallback((to: Screen) => setScreen(to), [setScreen])
  // Only a signed-in user can send one (the table takes their own rows); without a session the entry points are not there.
  const sendReport = useMemo(() => (client && userId ? (report: FeedbackReport) => sendFeedback(report, { client, userId, recoverSession: async () => (await recoverSession()) === true }) : null), [client, userId, recoverSession])
  if (deepLink !== null && screen === 'home' && readyData && queue && !needsOnboarding(readyData.settings)) {
    // (set during the render, before anything is drawn: Home is never shown on the way)
    setDeepLink(null)
    setSettingsAtReminders(true)
    setScreenNow('settings')
  }
  // (set during the render, like the deep link above: the note is not kept for a later visit to Home)
  if (topicsSaved !== null && screen !== 'home' && screen !== 'settings') setTopicsSaved(null)
  const savedNote = topicsSaved !== null && (screen === 'home' || screen === 'settings') ? <Snackbar key={topicsSaved} message={strings.topics.mixer.saved(strings.home.tiles.learn.label)} onDismiss={() => setTopicsSaved(null)} /> : null
  /** Where Back leads from the current screen. */
  const backTarget: Screen = backTargetFor(screen, screen === 'word' ? (open?.from ?? null) : null, feedback.esWord !== null, feedbackFrom, placementFrom, topicsFrom)
  // A screen opens at the top of the page (the one Back leads to gets its place back), not wherever the last one was scrolled to.
  useScreenScroll(screen, open?.from ?? null)
  // A screen with something open on top of it (a bottom sheet) can take the back press first: it closes that and says so.
  const backInterceptor = useRef<(() => boolean) | null>(null)
  const registerBack = useCallback((handler: (() => boolean) | null) => {
    backInterceptor.current = handler
  }, [])
  const goBack = useCallback(() => {
    if (backInterceptor.current?.()) return
    go(backTarget)
  }, [go, backTarget])

  // supabase-js drops its session when the auth server stops recognising it, and from then on sends the anon key:
  // sign in again at once and let the queue send what waited.
  useEffect(() => {
    if (!client || !userId) return
    return watchSessionLost(client, () => {
      void recoverSession().then((ok) => ok && queue?.retry())
    })
  }, [client, userId, recoverSession, queue])

  // Today's metrics row: accumulated on this device, pushed through the queue's lowest-priority lane.
  const metrics = useMemo(
    () =>
      queue && userId && getSettings
        ? createMetricsRecorder({
            store: createLocalMetricsStore(userId),
            enqueue: queue.enqueueMetrics,
            getSettings,
            // Seeding only: merges another device's counts into this one's before anything is pushed.
            fetchServerRow: async (date) => (client ? parseServerRow(await fetchServerMetricsRow(client, userId, date)) : null),
          })
        : null,
    [queue, userId, getSettings, client],
  )

  // On open: read today's server row once and merge it into the local row (a failed read changes nothing).
  useEffect(() => {
    void metrics?.seedToday()
  }, [metrics])

  // Theme: the synced choice (saved through the same settings path as the streak), localStorage until settings load.
  const applySettings = readyData?.applySettings
  const persistTheme = useMemo(
    () =>
      queue && applySettings
        ? (choice: ThemeChoice) => {
            const patch = themePatch(choice)
            applySettings(patch)
            queue.enqueueSettings(patch)
          }
        : null,
    [queue, applySettings],
  )
  const theme = useTheme(readyData?.settings ?? null, persistTheme)
  const activity = useRecentActivity(client, userId)

  // Queue resilience: closing confirmation while anything is unsaved, slow background retries once stuck.
  useEffect(() => {
    if (!queue) return
    const unbindClosing = bindClosingConfirmation(queue)
    const unbindStuck = bindStuckRetry(queue)
    const unbindPersist = bindPersistOnHide(queue)
    return () => {
      unbindClosing()
      unbindStuck()
      unbindPersist()
    }
  }, [queue])

  // Back online / app shown again: send queued writes and retry the degraded user data now, not at the next backoff step.
  const retryDegraded = readyData?.retryDegraded
  const retryNow = useRef<() => void>(() => {})
  useEffect(() => {
    retryNow.current = () => {
      checkAccount() // the app may have been in the background while the account was deleted
      retryEverything({ queue, retryDegraded })
    }
  })
  useEffect(() => bindReconnectTriggers(() => retryNow.current()), [])

  useEffect(() => {
    const { webApp } = getWebApp()
    webApp.ready()
    webApp.expand()
  }, [])

  useEffect(() => {
    let cancelled = false

    if (!client) return

    ensureSession(client, telegram.initData, telegram.user?.id ?? null).then((result) => {
      if (cancelled) return
      // before anything reads the device's storage for this account
      if (result.status === 'signed-in') rememberAccount(telegram.user?.id ?? null, result.userId)
      setAuth(result)
    })

    return () => {
      cancelled = true
    }
  }, [client, telegram])

  const native = nativeBackButton(getWebApp().webApp)
  useEffect(() => {
    if (!native) return
    if (screen === 'home') {
      native.hide()
      return
    }
    native.show()
    const onClick = () => goBack()
    native.onClick(onClick)
    return () => native.offClick(onClick)
  }, [native, screen, goBack])

  // Telegram's BackButton does the job where it exists; elsewhere each screen draws its own.
  const inPageBack = native ? undefined : goBack

  if (screen === 'settings' && readyData && queue) {
    return (
      <>
      <SettingsScreen
        data={readyData}
        queue={queue}
        theme={{ choice: theme.choice, set: theme.set }}
        onOpenDebug={() => setScreen('debug')}
        reminders={reminders}
        scrollToReminders={settingsAtReminders}
        onTakePlacement={() => {
          setPlacementFrom('settings')
          setScreen('placement')
        }}
        onOpenTopics={
          topicsOn
            ? () => {
                setTopicsFrom('settings')
                setScreen('topics')
              }
            : undefined
        }
        onOpenAbout={() => setScreen('about')}
        onOpenHow={(section) => {
          setHowSection(section)
          setScreen('how')
        }}
        onOpenWhatsNew={() => setScreen('whatsnew')}
        onRunIntro={() => setScreen('onboarding')}
        onShowHints={() => {
          setReplayTour(true)
          setScreen('home')
        }}
        onOpenFeedback={
          sendReport
            ? () => {
                setFeedback({ esWord: null, shown: null, key: null })
                setFeedbackFrom('settings')
                setFeedbackSent(null)
                setScreen('feedback')
              }
            : undefined
        }
        feedbackSent={feedbackSent?.screen === 'settings'}
        onBack={inPageBack}
      />
      {savedNote}
      </>
    )
  }

  // About: opened from Settings. Its "Write to us" is the way to ask for data to be deleted, and Back from that form returns here.
  if (screen === 'about' && readyData && queue) {
    return (
      <AboutScreen
        data={readyData}
        queue={queue}
        onOpenFeedback={
          sendReport
            ? () => {
                setFeedback({ esWord: null, shown: null, key: null })
                setFeedbackFrom('about')
                setFeedbackSent(null)
                setScreen('feedback')
              }
            : undefined
        }
        feedbackSent={feedbackSent?.screen === 'about'}
        onBack={inPageBack}
      />
    )
  }

  if (screen === 'feedback' && sendReport) {
    const about = feedback.esWord
    return (
      <FeedbackScreen
        key={about ?? 'general'}
        kind={about === null ? 'general' : 'word'}
        esWord={about}
        shownWord={feedback.shown}
        from={about === null ? 'settings' : 'word'}
        send={sendReport}
        onSent={() => {
          setFeedbackSent({ screen: about === null ? feedbackFrom : 'word', key: about === null ? null : feedback.key })
          go(backTarget)
        }}
        onClose={() => go(backTarget)}
        registerBack={registerBack}
        onBack={inPageBack}
      />
    )
  }

  if (screen === 'how') return <HowItWorks onBack={inPageBack} onDone={goBack} section={howSection} />

  // "What's new": opened from Settings; opening it is what clears the dot.
  if (screen === 'whatsnew' && readyData && queue) return <WhatsNewScreen data={readyData} queue={queue} onBack={inPageBack} />

  // The placement test on its own, from Settings or from Learn's suggestion; finishing or skipping it goes back to where it was opened from (as Back does).
  if (screen === 'placement' && readyData && queue) {
    return <PlacementScreen data={readyData} queue={queue} onExit={() => go(backTarget)} registerBack={registerBack} onBack={inPageBack} />
  }

  // "Run the intro again": from step 1, with the current values; finishing or leaving it goes back to Settings.
  if (screen === 'onboarding' && readyData && queue) {
    return <Onboarding data={readyData} queue={queue} mode="replay" onExit={() => setScreen('settings')} registerBack={registerBack} topicsOn={topicsOn} />
  }

  if (screen === 'debug') {
    if (!debugUnlocked) return <NotAvailable />
    return (
      <DebugScreen
        telegram={telegram}
        auth={auth}
        data={data}
        onBack={inPageBack}
        queue={queue}
        metrics={metrics}
        client={client}
        userId={userId}
      />
    )
  }

  if (screen === 'learn' && readyData && queue) {
    const learn = (topics: readonly Topic[] | null) => (
      <LearnScreen
        data={readyData}
        queue={queue}
        metrics={metrics}
        reminders={reminders}
        reviewLog={reviewLog}
        funnel={funnel}
        sendReport={sendReport}
        onHome={() => void go('home')}
        onReview={() => void go('review')}
        onPlacement={() => {
          setPlacementFrom('learn')
          setScreen('placement')
        }}
        onBack={inPageBack}
        registerBack={registerBack}
        topics={topics}
      />
    )
    return topicsOn ? <WithTopics>{learn}</WithTopics> : learn(null)
  }

  if (screen === 'review' && readyData && queue) {
    return (
      <ReviewScreen
        data={readyData}
        queue={queue}
        metrics={metrics}
        reviewLog={reviewLog}
        readLapses={readLapses}
        onHome={() => void go('home')}
        onLearn={() => void go('learn')}
        onBack={inPageBack}
      />
    )
  }

  if (screen === 'matching' && readyData && queue) {
    return (
      <MatchingScreen
        data={readyData}
        queue={queue}
        metrics={metrics}
        reviewLog={reviewLog}
        onHome={() => void go('home')}
        onBack={inPageBack}
        practice={todayRounds ? { rounds: todayRounds, onFinish: () => void go('home') } : undefined}
      />
    )
  }

  if ((screen === 'topics' || screen === 'topic') && topicsOn && readyData && queue) {
    return (
      <TopicsRoute
        data={readyData}
        queue={queue}
        topicId={screen === 'topic' ? topicId : null}
        onOpenTopic={(id) => {
          setTopicId(id)
          setScreen('topic')
        }}
        onOpenLearn={() => setScreen('learn')}
        onSaved={() => {
          setTopicsSaved(Date.now())
          go(topicsFrom)
        }}
        onLeave={() => go(backTarget)}
        registerBack={registerBack}
        onBack={inPageBack}
      />
    )
  }

  if (screen === 'words' && readyData && queue) {
    return (
      <WordsScreen
        data={readyData}
        queue={queue}
        savedView={wordsView.get()}
        onViewChange={wordsView.set}
        registerBack={registerBack}
        enrich={enrich}
        onOpen={(esWord) => {
          // The list hands over the word as stored; a word is found by its key (a word the user typed with a capital is not its own key).
          setOpen({ key: wordKey(esWord), from: 'words' })
          setScreen('word')
        }}
        onBack={inPageBack}
      />
    )
  }

  const openedWord = screen === 'word' && open ? readyData?.words.find((w) => wordKey(w.esWord) === open.key) : undefined
  if (openedWord && readyData && queue) {
    return (
      <WordDetail
        word={openedWord}
        data={readyData}
        queue={queue}
        registerBack={registerBack}
        onDeleted={() => go(backTarget)}
        onReport={
          sendReport
            ? (reported) => {
                setFeedback({ esWord: reported.named, shown: reported.shown, key: wordKey(openedWord.esWord) })
                setFeedbackSent(null)
                setScreen('feedback')
              }
            : undefined
        }
        reportSent={feedbackSent?.screen === 'word' && feedbackSent.key === wordKey(openedWord.esWord)}
        onOpenLearn={() => setScreen('learn')}
        onBack={inPageBack}
      />
    )
  }

  if (screen === 'cloze' && readyData && queue) {
    return <ClozeScreen data={readyData} queue={queue} metrics={metrics} reviewLog={reviewLog} onHome={() => void go('home')} onBack={inPageBack} scope={todayScope ?? undefined} probe={debugUnlocked} />
  }

  // Between the intro and the first lesson (see `startFirstLesson` below).
  if (screen === 'start' && readyData) {
    const count = selectLearnBatch(readyData.words, readyData.settings, new Date()).words.length
    return <StartScreen count={count} onStart={() => setScreen('learn')} onBack={inPageBack} />
  }

  // The first open of an account that has not finished the intro: it is shown instead of Home, and finishing it writes onboarding_done.
  if (screen === 'home' && readyData && queue && needsOnboarding(readyData.settings)) {
    // Someone who has learned nothing goes from the intro to their first lesson and not to Home; where there is nothing to learn (a goal of none), Home as before.
    const startFirstLesson = () => {
      const settings = readyData.getSettings()
      if (hasProgress(readyData.words) || selectLearnBatch(readyData.words, settings, new Date()).words.length === 0) return
      const patch = hintSeenPatch(settings, 'intro-start')
      if (patch) saveSetting(patch, { applySettings: readyData.applySettings, queue })
      funnel?.hit('start_shown')
      setScreen('start')
    }
    return <Onboarding data={readyData} queue={queue} mode="first" onExit={startFirstLesson} registerBack={registerBack} topicsOn={topicsOn} funnel={funnel} />
  }

  return (
    <>
    <HomeScreen
      auth={auth}
      data={data}
      onLearn={() => setScreen('learn')}
      onReview={() => setScreen('review')}
      onMatching={() => {
        setTodayRounds(null)
        setScreen('matching')
      }}
      onCloze={() => {
        setTodayScope(null)
        setScreen('cloze')
      }}
      // at the end of the day, the practice on the words learned today: Matching as the rounds of a batch (which counts for nothing and never touches the schedule), Cloze scoped to them
      onMatchingToday={
        readyData
          ? () => {
              setTodayRounds(todayMatchingRounds(readyData.words, readyData.settings, new Date()))
              setScreen('matching')
            }
          : undefined
      }
      onClozeToday={
        readyData
          ? () => {
              setTodayScope(learnedTodayKeys(readyData.words, new Date()))
              setScreen('cloze')
            }
          : undefined
      }
      onWords={() => setScreen('words')}
      onTopics={
        topicsOn
          ? () => {
              setTopicsFrom('home')
              setScreen('topics')
            }
          : undefined
      }
      onSettings={() => setScreen('settings')}
      activity={activity}
      onOpenWord={(word) => {
        setOpen({ key: wordKey(word.esWord), from: 'home' })
        setScreen('word')
      }}
      queue={queue}
      metrics={metrics}
      replayTour={replayTour}
      onTourEnd={() => setReplayTour(false)}
    />
    {savedNote}
    </>
  )
}

export default App

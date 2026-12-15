// A page for the real-browser Review session test (src/lib/review.browser.test.ts): the real Home and Review screens over a word list that
// really changes as words are rated (Review's ratings go through applyProgress), with a write queue that only records. Query: due=50 (how many
// words are due, the nth one n hours overdue: vieja50 is the most overdue), soon=4 (one more word, "pronta", that comes due that many seconds from now),
// notice=1 (a data-loading notice shows between the advice card and the word of the day), pool=30 (that many words not yet learned: Learn has something to offer), limit=300 (the daily new-word goal: how many Learn offers is the smaller of it and the pool), met=1 (today's new-word goal is already reached), forgot=vieja1:3 (the review log holds that many earlier sittings in which the word was rated Again), real=1 (the real dictionary and overlay are loaded too, so the word of the day shows). The streak starts at 4, last counted yesterday.
import { useCallback, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import { applyFavoriteFlag, applyHiddenFlag, applyProgressUpdates, applySettingsPatch } from '../data/mutations'
import { localDateKey, localYesterdayKey } from '../data/dates'
import { parseSettings } from '../data/settings'
import { createWriteQueue } from '../data/writeQueue'
import type { ProgressUpdate, SettingsPatch, Word } from '../data/types'
import { parseDictionary } from '../data/dictionary'
import { parseFallbackExamples, parseRioOverlay } from '../data/rio'
import { HomeScreen } from '../screens/Home'
import { ReviewScreen } from '../screens/Review'
import { makeWord } from './makeWord'

const params = new URLSearchParams(location.search)
const due = Number(params.get('due') ?? 50)
const soon = Number(params.get('soon') ?? 0)
const met = params.get('met') === '1'
const notice = params.get('notice') === '1'
const pool = Number(params.get('pool') ?? 0)
const limit = Number(params.get('limit') ?? 10)

const forgot = (params.get('forgot') ?? '').split(',').filter(Boolean).map((pair) => pair.split(':'))
const readLapses = async () => forgot.flatMap(([es_word, times]) => Array.from({ length: Number(times) }, (_, i) => ({ es_word, session_id: `before-${i}` })))

const sent: { progress: string[]; settings: SettingsPatch[]; hidden: string[] } = { progress: [], settings: [], hidden: [] }
;(window as never as { __sent: typeof sent }).__sent = sent
;(window as never as { __opened: string[] }).__opened = [] // the words the word-of-the-day row opened
const queue = createWriteQueue(
  { sendProgress: async (updates) => void sent.progress.push(...updates.map((u) => u.esWord)), sendSettings: async (patch) => void sent.settings.push(patch), sendHidden: async (ops) => void sent.hidden.push(...ops.map((op) => `${op.esWord}:${op.hidden}`)) },
  { retryDelaysMs: [1], sleep: async () => {} },
)

const now = Date.now()
const hour = 3_600_000
const initial: Word[] = [
  ...Array.from({ length: due }, (_, i) => makeWord(`vieja${i + 1}`, { rank: i + 1, repetitions: 2, interval: 3, easeFactor: 2.5, nextReview: new Date(now - (i + 1) * hour) })),
  ...Array.from({ length: pool }, (_, i) => makeWord(`nueva${i + 1}`, { rank: 1000 + i })),
  ...(soon > 0 ? [makeWord('pronta', { rank: due + 1, repetitions: 2, interval: 3, easeFactor: 2.5, nextReview: new Date(now + soon * 1000) })] : []),
]

export function Harness({ extra = [] }: { extra?: readonly Word[] }) {
  const [screen, setScreen] = useState<'home' | 'review'>('home')
  const [start] = useState<readonly Word[]>(() => [...extra, ...initial])
  const [words, setWords] = useState<readonly Word[]>(start)
  const [settings, setSettings] = useState(() =>
    parseSettings({
      daily_new_word_limit: limit,
      streak_count: 4,
      streak_last_activity_date: localYesterdayKey(new Date()),
      ...(met ? { new_words_learned_today_count: limit, new_words_learned_today_date: localDateKey(new Date()) } : {}),
    }),
  )
  // The latest settings, updated at once (as useUserData does).
  const latest = useRef(settings)
  // The latest words, updated at once by a rating (as useUserData does), so "is a review still due?" right after a rating already sees it.
  const latestWords = useRef<readonly Word[]>(start)
  const applyProgress = useCallback((updates: readonly ProgressUpdate[]) => {
    latestWords.current = applyProgressUpdates(latestWords.current, updates)
    setWords(latestWords.current)
  }, [])
  const applyHidden = useCallback((esWords: readonly string[], hidden: boolean) => {
    latestWords.current = applyHiddenFlag(latestWords.current, esWords, hidden)
    setWords(latestWords.current)
  }, [])
  const applyFavorite = useCallback((esWords: readonly string[], favorite: boolean) => {
    latestWords.current = applyFavoriteFlag(latestWords.current, esWords, favorite)
    setWords(latestWords.current)
  }, [])
  const applySettings = useCallback((patch: SettingsPatch) => {
    latest.current = applySettingsPatch(latest.current, patch)
    setSettings(latest.current)
  }, [])
  const data = useMemo(() => ({ words, settings, getSettings: () => latest.current, getWords: () => latestWords.current, applyProgress, applySettings, applyHidden, applyFavorite }) as never, [words, settings, applyProgress, applySettings, applyHidden, applyFavorite])

  if (screen === 'review') return <ReviewScreen data={data} queue={queue} metrics={null} readLapses={readLapses} onHome={() => setScreen('home')} onLearn={() => {}} />
  return (
    <HomeScreen
      botUrl={new URLSearchParams(location.search).get('bot') === '1' ? 'https://t.me/riopalabras_test_bot' : null} // the card about the bot only where a test asks for it (?bot=1): the real address would make every test depend on the environment
      auth={{ status: 'no-telegram' }}
      data={{ status: 'ready', data: { ...(data as object), words, degraded: notice ? ['user_hidden_words'] : [], retryDegraded: () => {} } } as never}
      onLearn={() => {}}
      onReview={() => setScreen('review')}
      onOpenWord={(word) => void ((window as never as { __opened: string[] }).__opened.push(word.esWord))}
      onMatching={() => {}}
      onCloze={() => {}}
      queue={null}
      metrics={null}
    />
  )
}

const root = createRoot(document.getElementById('root')!)
if (params.get('real') === '1') {
  void Promise.all(['/words_enriched.json', '/rio_overlay.json', '/examples_fallback.json'].map((url) => fetch(url).then((r) => r.json()))).then(([dictionary, overlay, fallback]) =>
    root.render(<Harness extra={parseDictionary(dictionary, parseRioOverlay(overlay), parseFallbackExamples(fallback))} />),
  )
} else {
  root.render(<Harness />)
}

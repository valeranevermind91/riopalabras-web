// A page for the real-browser topics test (src/lib/topics.browser.test.ts): the real list of topics and a topic over the real dictionary and the real public/topics.json, with a
// little progress on the first topic's words and a write queue whose senders just record what they are given (window.__sent). Screens swap the way App swaps them.
// ?lang=ru for Russian, ?goal=N for the daily goal (10 by default), ?topic=id opens that topic at once (without it the mixer is the page), ?mix=<json> is the stored topic_mix.
import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { effectiveLanguage, setLanguage, useLanguage } from '../lib/language'
import '../index.css'
import { parseDictionary } from '../data/dictionary'
import { createTombstoneClearer } from '../data/customWords'
import { parseNounGender } from '../data/gender'
import { applyFavoriteFlag, applyProgressUpdates, applySettingsPatch, removeCustomWord, upsertCustomWord } from '../data/mutations'
import { parseRioOverlay } from '../data/rio'
import { parseSettings } from '../data/settings'
import { parseTopics } from '../data/topics'
import { createWriteQueue } from '../data/writeQueue'
import type { CustomWordOp, Word } from '../data/types'
import { TopicsRoute } from '../screens/Topics'

const params = new URLSearchParams(location.search)
const sent: { favorites: { esWord: string; favorite: boolean }[]; words: CustomWordOp[]; settings: Record<string, unknown>[] } = { favorites: [], words: [], settings: [] }
;(window as never as { __sent: typeof sent }).__sent = sent
const tombstones = createTombstoneClearer()
const queue = createWriteQueue(
  {
    sendProgress: async () => {},
    sendSettings: async (patch) => void sent.settings.push(patch),
    sendFavorites: async (ops) => void sent.favorites.push(...(ops as never[])),
    sendHidden: async () => {},
    sendWords: async (ops) => void sent.words.push(...ops),
  },
  { retryDelaysMs: [1], sleep: async () => {}, onWordsDeleted: tombstones.clear },
)

async function boot() {
  const [dictionary, rio, gender, topicsFile] = await Promise.all(['words_enriched', 'rio_overlay', 'noun_gender', 'topics'].map((f) => fetch(`/${f}.json`).then((r) => r.json())))
  const base = parseDictionary(dictionary, parseRioOverlay(rio), null, parseNounGender(gender))
  const topics = parseTopics(topicsFile)
  const day = 24 * 60 * 60 * 1000
  const now = Date.now()
  // The first topic: its 1st word is well learned, its 2nd is learning, its 3rd is starred.
  const first = topics[0].words
  const updates = [
    { esWord: first[0], easeFactor: 2.5, interval: 30, repetitions: 3, nextReview: new Date(now + 5 * day) },
    { esWord: first[1], easeFactor: 2.5, interval: 5, repetitions: 2, nextReview: new Date(now + day) },
  ]
  const start = applyFavoriteFlag(applyProgressUpdates(base, updates), [first[2]], true, now - 3600_000)
  ;(window as never as { __fixture: unknown }).__fixture = { topics: topics.map((t) => t.id), first, learned: first[0], learning: first[1], starred: first[2] }
  createRoot(document.getElementById('root')!).render(<Harness start={start} />)
  ;(window as never as { __ready: boolean }).__ready = true
}

export function Harness({ start }: { start: readonly Word[] }) {
  useLanguage()
  const [words, setWords] = useState(start)
  const [topicId, setTopicId] = useState<string | null>(params.get('topic'))
  const [learnOpened, setLearnOpened] = useState(false)
  // What App does after Save (returns to where the mixer was opened, which then shows a note) and after "Don't save", as flags the test reads.
  const [saved, setSaved] = useState(false)
  const [left, setLeft] = useState(false)
  const backInterceptor = useRef<(() => boolean) | null>(null)
  const registerBack = useCallback((handler: (() => boolean) | null) => {
    backInterceptor.current = handler
  }, [])
  useEffect(() => {
    ;(window as never as { __pressBack: () => string }).__pressBack = () => (backInterceptor.current?.() ? 'closed-sheet' : 'left')
  }, [])
  const [settings, setSettings] = useState(() => parseSettings({ guess_first: params.get('guess') === '1', daily_new_word_limit: Number(params.get('goal') ?? 10), ...(params.get('lang') ? { ui_language: params.get('lang') } : {}), ...(params.get('mix') ? { topic_mix: JSON.parse(params.get('mix')!) } : {}) }))
  useEffect(() => {
    setLanguage(effectiveLanguage(settings.uiLanguage))
  }, [settings.uiLanguage])
  const latestSettings = useRef(settings)
  const getSettings = useCallback(() => latestSettings.current, [])
  const applySettings = useCallback((patch: Record<string, unknown>) => {
    latestSettings.current = applySettingsPatch(latestSettings.current, patch)
    setSettings(latestSettings.current)
  }, [])
  const applyFavorite = useCallback((esWords: readonly string[], favorite: boolean) => setWords((w) => applyFavoriteFlag(w, esWords, favorite)), [])
  const upsertCustom = useCallback((word: Word) => setWords((w) => upsertCustomWord(w, word)), [])
  const removeCustom = useCallback((esWord: string) => setWords((w) => removeCustomWord(w, esWord)), [])
  const data = { words, settings, getSettings, applySettings, degraded: [], applyFavorite, upsertCustomWord: upsertCustom, removeCustomWord: removeCustom } as never
  if (learnOpened) return <p id="learn-opened">Learn</p>
  if (saved) return <p id="mixer-saved">Saved</p>
  if (left) return <p id="mixer-left">Left</p>
  return <TopicsRoute data={data} queue={queue} topicId={topicId} onOpenTopic={setTopicId} onOpenLearn={() => setLearnOpened(true)} onSaved={() => setSaved(true)} onLeave={() => setLeft(true)} registerBack={registerBack} onBack={() => (topicId ? setTopicId(null) : setLeft(true))} />
}

void boot()

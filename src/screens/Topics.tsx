import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ScreenHeader } from '../components/ScreenHeader'
import { Snackbar } from '../components/Snackbar'
import { StateDot } from '../components/WordRow'
import { BottomSheet } from '../components/WordsSheets'
import { headword } from '../data/headword'
import { translationsFor } from '../data/relation'
import { translationLines } from '../data/translations'
import {
  addableWords,
  addablePhrases,
  addPhrase,
  addWords,
  daysToTeach,
  indexWords,
  itemState,
  learnedShare,
  phraseState,
  starredPerDay,
  topicTally,
  wordOf,
  type ItemState,
  type Topic,
  type TopicIcon,
  type TopicPhrase,
} from '../data/topics'
import { waitingStars } from '../data/starred'
import type { UserData } from '../data/useUserData'
import type { WriteQueue } from '../data/writeQueue'
import type { WordKind } from '../data/wordState'
import { haptic } from '../lib/telegram'
import { useTopics, type TopicsState } from '../lib/useTopics'
import { strings } from '../strings'
import { timeText, topicName } from './topicsText'

const t = strings.topics

const ICONS: Record<TopicIcon, ReactNode> = {
  cart: (
    <>
      <path d="M3 4h2l2.2 10.2a1 1 0 0 0 1 .8h8.6a1 1 0 0 0 1-.8L19.5 8H6" />
      <circle cx="9" cy="19" r="1.4" />
      <circle cx="17" cy="19" r="1.4" />
    </>
  ),
  cup: (
    <>
      <path d="M4 9h12v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" />
      <path d="M16 10h2a2 2 0 0 1 0 4h-2M8 3v3M12 3v3" />
    </>
  ),
  cross: (
    <>
      <path d="M12 5v14M5 12h14" />
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    </>
  ),
  bus: (
    <>
      <rect x="5" y="4" width="14" height="12" rx="3" />
      <path d="M5 11h14M8 19l1-3M16 19l-1-3" />
      <circle cx="9" cy="13.5" r=".6" />
      <circle cx="15" cy="13.5" r=".6" />
    </>
  ),
  house: (
    <>
      <path d="M4 11l8-7 8 7" />
      <path d="M6 10v9h12v-9M10 19v-5h4v5" />
    </>
  ),
  bank: <path d="M3 9l9-5 9 5M5 10v7M10 10v7M14 10v7M19 10v7M3 20h18" />,
  chat: <path d="M5 5h14v10H11l-4 4v-4H5z" />,
  hand: <path d="M8 12V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8c0 3-2 6-5.5 6S6 17 6 14v-2a1.5 1.5 0 0 1 2-1.4" />,
  briefcase: (
    <>
      <rect x="3.5" y="7" width="17" height="12" rx="2" />
      <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3.5 12.5h17" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
    </>
  ),
  dumbbell: <path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12" />,
}

export function TopicIconSvg({ icon }: { icon: TopicIcon }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[icon]}
    </svg>
  )
}

// ---- the way in, on Home ----

/** The row on Home under the word of the day: the way into the topics (only drawn where the topic_sets flag is on). */
export function TopicsRow({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" className="wotd topics-row" aria-label={t.rowAria} data-hint="topics" onClick={onOpen}>
      <span className="wotd-icon topics-row-icon" aria-hidden="true">
        <TopicIconSvg icon="cart" />
      </span>
      <span className="wotd-body">
        <span className="wotd-label">{t.rowLabel}</span>
        <span className="topics-row-title">{t.rowTitle}</span>
      </span>
      <svg className="wotd-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  )
}

// ---- the list of topics ----

interface TopicsScreenProps {
  data: UserData
  topics: TopicsState
  onRetry: () => void
  onOpenTopic: (id: string) => void
  onBack?: () => void
}

export function TopicsScreen({ data, topics, onRetry, onOpenTopic, onBack }: TopicsScreenProps) {
  const now = useMemo(() => new Date(), [])
  const index = useMemo(() => indexWords(data.words), [data.words])
  return (
    <main className="screen topics">
      <ScreenHeader title={t.title} onBack={onBack} />
      {topics.status === 'loading' && <p className="topics-note">{t.loading}</p>}
      {topics.status === 'failed' && (
        <>
          <p className="error">{t.loadFailed}</p>
          <button type="button" className="btn btn-secondary" onClick={onRetry}>
            {strings.common.retry}
          </button>
        </>
      )}
      {topics.status === 'ready' && (
        <>
          <p className="topics-intro">{t.intro}</p>
          <ul className="topic-list">
            {topics.topics.map((topic) => {
              const tally = topicTally(topic, index, now)
              const learned = tally.words.learned + tally.phrases.learned
              const total = tally.words.total + tally.phrases.total
              return (
                <li key={topic.id}>
                  <button type="button" className="topic-card" aria-label={t.openTopic(topicName(topic))} onClick={() => onOpenTopic(topic.id)}>
                    <span className="topic-icon" aria-hidden="true">
                      <TopicIconSvg icon={topic.icon} />
                    </span>
                    <span className="topic-card-body">
                      <span className="topic-card-name">{topicName(topic)}</span>
                      <span className="topic-card-sub">{t.summary(tally.words.total, tally.phrases.total, learned)}</span>
                      <span className="topic-bar" role="img" aria-label={t.progress(learned, total)}>
                        <span className="topic-bar-fill" style={{ width: `${Math.round(learnedShare(tally) * 100)}%` }} />
                      </span>
                    </span>
                    <svg className="topic-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M9 6l6 6-6 6" />
                    </svg>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </main>
  )
}

// ---- one topic ----

type Segment = 'words' | 'phrases'

interface TopicScreenProps {
  topic: Topic
  data: UserData
  queue: WriteQueue
  onOpenLearn: () => void
  registerBack: (handler: (() => boolean) | null) => void
  onBack?: () => void
  /** The segment it opens on (the words; tests open the phrases). */
  initialSegment?: Segment
}

const dotKind = (state: ItemState): WordKind => (state === 'learned' ? 'wellLearned' : state === 'learning' ? 'learning' : 'new')

export function TopicScreen({ topic, data, queue, onOpenLearn, registerBack, onBack, initialSegment = 'words' }: TopicScreenProps) {
  const [segment, setSegment] = useState<Segment>(initialSegment)
  const [confirming, setConfirming] = useState<Segment | null>(null)
  const [note, setNote] = useState<{ n: number; id: number } | null>(null)
  const now = useMemo(() => new Date(), [])
  const index = useMemo(() => indexWords(data.words), [data.words])
  const tally = topicTally(topic, index, now)
  const shown = tally[segment]
  const addable = segment === 'words' ? addableWords(topic, index, now).length : addablePhrases(topic, index, now).length

  // a back press first closes the sheet
  useEffect(() => {
    registerBack(() => {
      if (confirming === null) return false
      setConfirming(null)
      return true
    })
    return () => registerBack(null)
  }, [confirming, registerBack])

  const deps = { words: data.words, getSettings: data.getSettings, applySettings: data.applySettings, upsertCustomWord: data.upsertCustomWord, removeCustomWord: data.removeCustomWord, applyFavorite: data.applyFavorite, queue }
  const added = (n: number) => {
    if (n > 0) {
      haptic('success')
      setNote((prev) => ({ n, id: (prev?.id ?? 0) + 1 }))
    }
  }
  const addOneWord = (esWord: string) => {
    const word = wordOf(index, esWord)
    if (word) added(addWords([word], deps))
  }
  const addOnePhrase = (phrase: TopicPhrase) => added(addPhrase(phrase, index, deps) ? 1 : 0)
  const addAll = (which: Segment) => {
    setConfirming(null)
    if (which === 'words') {
      added(addWords(addableWords(topic, index, now), deps))
      return
    }
    // each phrase is added against the words as they are now: the ones added a moment ago are in the index below, so a repeat of one is only a duplicate
    let n = 0
    for (const phrase of addablePhrases(topic, index, now)) if (addPhrase(phrase, index, deps)) n++
    added(n)
  }

  const waiting = waitingStars(data.words).length
  const goal = data.settings.dailyNewWordLimit
  const name = topicName(topic)
  return (
    <main className="screen topic">
      <ScreenHeader title={name} onBack={onBack} />
      <div className="topic-chips">
        {(['learned', 'learning', 'queued', 'new'] as const).map((k) => {
          const n = shown[k]
          return n > 0 ? (
            <span key={k} className="topic-chip">
              {t.chips[k](n)}
            </span>
          ) : null
        })}
      </div>
      <div className="segmented" role="group" aria-label={t.segmentsLabel}>
        {(['words', 'phrases'] as const).map((s) => (
          <button key={s} type="button" className={segment === s ? 'segment is-active' : 'segment'} aria-pressed={segment === s} onClick={() => setSegment(s)}>
            {t.segments[s]} <span className="segment-count">{tally[s].total}</span>
          </button>
        ))}
      </div>
      <button type="button" className="btn btn-primary topic-add-all" disabled={addable === 0} onClick={() => {
          setNote(null)
          setConfirming(segment)
        }}>
        {addable === 0 ? t.allAdded : t.addAll(addable)}
      </button>
      <p className="topic-note">{segment === 'words' ? t.wordsNote(goal) : t.phrasesNote}</p>

      <ul className="topic-items">
        {segment === 'words'
          ? topic.words.map((key) => {
              const word = wordOf(index, key)
              if (!word) return null
              const state = itemState(word, now)
              const texts = translationLines(translationsFor(word), data.settings)
              const head = headword(word).text
              return (
                <li key={key}>
                  <Item
                    head={head}
                    tag={strings.words.posTag[word.pos.toLowerCase()] ?? word.pos}
                    line={texts.map((l) => l.text).join(' · ')}
                    state={state}
                    onAdd={() => addOneWord(word.esWord)}
                  />
                </li>
              )
            })
          : topic.phrases.map((phrase) => {
              const state = phraseState(index, phrase, now)
              const texts = translationLines({ ru: phrase.ru, en: phrase.en }, data.settings)
              return (
                <li key={phrase.es}>
                  <Item
                    head={phrase.es}
                    tag={t.kind[phrase.pos] ?? phrase.pos}
                    line={texts.map((l) => l.text).join(' · ')}
                    example={phrase.example}
                    state={state}
                    onAdd={() => addOnePhrase(phrase)}
                  />
                </li>
              )
            })}
      </ul>

      {note && <Snackbar key={note.id} message={t.addedNote(note.n)} actionLabel={strings.hints.openLearn} onAction={onOpenLearn} onDismiss={() => setNote(null)} />}

      {confirming && (
        <BottomSheet label={confirming === 'words' ? t.confirm.wordsTitle(addable) : t.confirm.phrasesTitle(addable)} onClose={() => setConfirming(null)}>
          <div className="confirm-delete topic-confirm">
            <h2>{confirming === 'words' ? t.confirm.wordsTitle(addable) : t.confirm.phrasesTitle(addable)}</h2>
            <p>{confirming === 'words' ? t.confirm.wordsBody(goal, starredPerDay(goal), timeText(daysToTeach(waiting + addable, goal))) : t.confirm.phrasesBody}</p>
            <div className="form-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setConfirming(null)}>
                {t.confirm.cancel}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => addAll(confirming)}>
                {t.confirm.ok}
              </button>
            </div>
          </div>
        </BottomSheet>
      )}
    </main>
  )
}

function Item({ head, tag, line, example, state, onAdd }: { head: string; tag: string; line: string; example?: string; state: ItemState; onAdd: () => void }) {
  return (
    <div className="topic-item">
      <div className="topic-item-main">
        <span className="word-row-top">
          <StateDot kind={dotKind(state)} />
          <span className="word-row-head">{head}</span>
          <span className="word-row-pos">{tag}</span>
        </span>
        {line && <span className="topic-item-line">{line}</span>}
        {example && <span className="topic-item-example">{example}</span>}
      </div>
      {state === 'new' ? (
        <button type="button" className="topic-add" aria-label={t.addAria(head)} onClick={onAdd}>
          {t.add}
        </button>
      ) : state === 'unavailable' ? null : (
        <span className={`topic-state is-${state}`}>
          {state === 'queued' && (
            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
              <path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1L3.2 9.6l6.1-.8L12 3.2z" />
            </svg>
          )}
          {t.state[state]}
        </span>
      )}
    </div>
  )
}

/**
 * The topics screens: the list, or one topic when `topicId` names one. The topics file is asked for here, the first time either opens, so nothing is requested while the flag is off
 * (the screens are never drawn then). A topic that is not in the file (a stale link, a file that changed) is the list.
 */
export function TopicsRoute({ data, queue, topicId, onOpenTopic, onOpenLearn, registerBack, onBack }: { data: UserData; queue: WriteQueue; topicId: string | null; onOpenTopic: (id: string) => void; onOpenLearn: () => void; registerBack: (handler: (() => boolean) | null) => void; onBack?: () => void }) {
  const { state, retry } = useTopics()
  const topic = topicId !== null && state.status === 'ready' ? state.topics.find((x) => x.id === topicId) : undefined
  if (topic) return <TopicScreen key={topic.id} topic={topic} data={data} queue={queue} onOpenLearn={onOpenLearn} registerBack={registerBack} onBack={onBack} />
  return <TopicsScreen data={data} topics={state} onRetry={retry} onOpenTopic={onOpenTopic} onBack={onBack} />
}

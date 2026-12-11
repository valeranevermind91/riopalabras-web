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
import { hintSeenPatch } from '../data/hints'
import { saveSetting } from '../data/settingsActions'
import { MIX_STEPS, MIX_USUAL, PHRASE_STEPS, mixEffect, PHRASE_USUAL, USUAL_MIX, isUsualMix, positionOf, sameMix, priorityTopics, topicMixPatch, topicProgress, withPhrase, withPosition, type TopicMix } from '../data/topicMix'
import type { UserSettings, Word } from '../data/types'
import { StepSlider } from '../components/StepSlider'
import type { UserData } from '../data/useUserData'
import type { WriteQueue } from '../data/writeQueue'
import type { WordKind } from '../data/wordState'
import { haptic } from '../lib/telegram'
import { useTopics, type TopicsState } from '../lib/useTopics'
import { strings } from '../strings'
import { effectText, timeText, topicName } from './topicsText'

const t = strings.topics

/** From this many topics set to Important the mixer says, in a line, that each comes up less often. Nothing is refused: it is a note, not a limit. */
const CROWDED_AT = 3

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

/** A neutral icon for "set up what you learn": three sliders (the cart was the first topic's, and read as shopping). */
export function MixIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="17" r="2" />
    </svg>
  )
}

// ---- the way in, on Home ----

/**
 * The row on Home under the word of the day (only drawn where the topic_sets flag is on): how far the person has come in the topics they have not switched off, and what they named
 * important. It opens the mixer. The topics file is read here, the first time Home shows it; until it is read, or when it cannot be, there is no row.
 */
export function TopicsStatusRow({ settings, words, onOpen }: { settings: UserSettings; words: readonly Word[]; onOpen: () => void }) {
  const { state } = useTopics()
  const now = useMemo(() => new Date(), [])
  const mix = settings.topicMix
  const progress = useMemo(() => (state.status === 'ready' ? topicProgress(state.topics, mix, words, now) : null), [state, mix, words, now])
  if (state.status !== 'ready' || progress === null) return null
  const priority = priorityTopics(state.topics, mix).map(topicName)
  const line = isUsualMix(mix) ? t.row.usual : priority.length > 0 ? t.row.important(priority.join(', ')) : t.row.custom
  const learned = progress.total === null ? t.row.learned(progress.learned) : t.row.learnedPriority(progress.learned, progress.total)
  return (
    <button type="button" className="wotd topics-row" aria-label={t.row.aria(learned, line)} data-hint="topics" onClick={onOpen}>
      <span className="wotd-icon topics-row-icon" aria-hidden="true">
        <MixIcon />
      </span>
      <span className="wotd-body">
        <span className="wotd-label">{t.row.label}</span>
        <span className="topics-row-title">{learned}</span>
        <span className="topics-row-line">{line}</span>
        {progress.total !== null && (
          <span className="topics-row-bar" aria-hidden="true">
            <span className="topics-row-bar-fill" style={{ width: `${progress.total === 0 ? 0 : Math.round((progress.learned / progress.total) * 100)}%` }} />
          </span>
        )}
      </span>
      <svg className="wotd-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  )
}

/** The card for people who learned before the mixer existed: one, dismissible, in the place of the row until it is closed or the mixer is opened. */
export function TopicsCard({ onOpen, onClose }: { onOpen: () => void; onClose: () => void }) {
  return (
    <div className="topics-card" data-hint="topics">
      <span className="topics-card-icon" aria-hidden="true">
        <MixIcon />
      </span>
      <div className="topics-card-body">
        <p className="topics-card-text">{t.card.text}</p>
        <button type="button" className="topics-card-open" onClick={onOpen}>
          {t.card.open}
        </button>
      </div>
      <button type="button" className="topics-card-close" aria-label={t.card.close} onClick={onClose}>
        <span aria-hidden="true">×</span>
      </button>
    </div>
  )
}

// ---- the mixer ----

interface MixerProps {
  data: UserData
  queue: WriteQueue
  topics: TopicsState
  /** What is being chosen on this screen; it is only written when Save is pressed. */
  draft: TopicMix
  setDraft: (mix: TopicMix) => void
  onRetry: () => void
  onOpenTopic: (id: string) => void
  /** Saved: the screen the person came from is shown again, with a note. */
  onSaved: () => void
  /** Leave without saving (always given; `onBack` is the in-page Back button, which Telegram's own makes unnecessary). */
  onLeave: () => void
  onBack?: () => void
  registerBack: (handler: (() => boolean) | null) => void
}

const lookOfTopic = (step: number): 'off' | 'high' | 'plain' => (step === 0 ? 'off' : step === MIX_STEPS - 1 ? 'high' : 'plain')
const lookOfPhrase = (step: number): 'off' | 'high' | 'plain' => (step === 0 ? 'off' : 'plain')

/** The phrase share, as the slider card shows it (also the second question of the intro's topics step). */
export function PhraseShareSlider({ value, onChange }: { value: number; onChange: (step: number) => void }) {
  return (
    <div className="mixer-card mixer-phrases">
      <div className="mixer-phrases-head">
        <span className="mixer-phrases-title">{t.mixer.phraseTitle}</span>
        <span className="mixer-state">{t.mixer.phraseSteps[value]}</span>
      </div>
      <p className="mixer-phrases-hint">{t.mixer.phraseHints[value]}</p>
      <StepSlider value={value} steps={PHRASE_STEPS} usual={PHRASE_USUAL} onChange={onChange} label={t.mixer.phraseLabel} valueText={(s) => t.mixer.phraseSteps[s]} look={lookOfPhrase} />
      <div className="mixer-ticks" aria-hidden="true">
        {t.mixer.phraseSteps.map((label, i) => (
          <span key={label} className={i === value ? 'is-on' : undefined}>
            {label}
          </span>
        ))}
      </div>
    </div>
  )
}

/**
 * Settings → Topics, and where Home's row and card lead: what the person wants to learn first. One slider per topic (off, less, usual, more, priority), one for the share of phrases.
 * Nothing is written while the sliders move: the choice is a draft until Save is pressed (one settings write through the queue), and leaving with a draft that differs from what is
 * saved asks first (the in-page Back and Telegram's own). Opening it marks the card about it on Home as seen.
 */
export function TopicMixer({ data, queue, topics, draft, setDraft, onRetry, onOpenTopic, onSaved, onLeave, onBack, registerBack }: MixerProps) {
  const deps = { getSettings: data.getSettings, applySettings: data.applySettings, queue }
  const dirty = !sameMix(draft, data.settings.topicMix)
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    const patch = hintSeenPatch(data.getSettings(), 'topics-card')
    if (patch) saveSetting(patch, deps)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the screen opens
  }, [])
  // The back press (Telegram's button) closes the question first, asks when there is something unsaved, and otherwise lets the screen go.
  useEffect(() => {
    registerBack(() => {
      if (asking) {
        setAsking(false)
        return true
      }
      if (dirty) {
        setAsking(true)
        return true
      }
      return false
    })
    return () => registerBack(null)
  }, [asking, dirty, registerBack])
  const save = () => {
    saveSetting(topicMixPatch(draft), deps)
    onSaved()
  }
  const mix = draft
  return (
    <main className="screen topics mixer">
      <ScreenHeader title={t.mixer.title} onBack={onBack ? () => (dirty ? setAsking(true) : onBack()) : undefined} />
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
          <p className="mixer-lead">{t.mixer.lead}</p>
          <p className="mixer-effect">{effectText(mixEffect(data.settings.dailyNewWordLimit, mix, topics.topics, waitingStars(data.words).length))}</p>
          <div className="mixer-info">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5M12 8h.01" />
            </svg>
            <p>{t.mixer.note}</p>
          </div>
          <PhraseShareSlider value={mix.phrase} onChange={(step) => setDraft(withPhrase(mix, step))} />
          <section className="mixer-topics" aria-labelledby="mixer-topics-head">
            <div className="mixer-topics-head">
              <h2 id="mixer-topics-head">{t.mixer.topicsHead}</h2>
              <span>{t.mixer.scaleHint}</span>
            </div>
            {priorityTopics(topics.topics, mix).length >= CROWDED_AT && (
              <p className="mixer-crowded" role="status">
                {t.mixer.crowded}
              </p>
            )}
            <ul className="mixer-card mixer-list">
              {topics.topics.map((topic) => {
                const step = positionOf(mix, topic.id)
                const name = topicName(topic)
                return (
                  <li key={topic.id} className={step === 0 ? 'mixer-row is-off' : 'mixer-row'}>
                    <div className="mixer-top">
                      <span className="mixer-icon" aria-hidden="true">
                        <TopicIconSvg icon={topic.icon} />
                      </span>
                      <button type="button" className="mixer-name" aria-label={t.mixer.openTopic(name)} onClick={() => onOpenTopic(topic.id)}>
                        <b>{name}</b>
                        <span className="mixer-counts">
                          {t.mixer.counts(topic.words.length, topic.phrases.length)}
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M9 6l6 6-6 6" />
                          </svg>
                        </span>
                      </button>
                      <span className={step === MIX_STEPS - 1 ? 'mixer-state is-high' : step === 0 ? 'mixer-state is-off' : 'mixer-state'}>{t.mixer.levels[step]}</span>
                    </div>
                    <StepSlider value={step} steps={MIX_STEPS} usual={MIX_USUAL} onChange={(s) => setDraft(withPosition(mix, topic.id, s))} label={t.mixer.sliderLabel(name)} valueText={(s) => t.mixer.levels[s]} look={lookOfTopic} />
                  </li>
                )
              })}
            </ul>
            {!isUsualMix(mix) && (
              <button type="button" className="mixer-reset" onClick={() => setDraft(USUAL_MIX)}>
                {t.mixer.reset}
              </button>
            )}
          </section>
        </>
      )}
      {topics.status === 'ready' && (
        <div className="mixer-bar">
          <button type="button" className="btn btn-primary" disabled={!dirty} onClick={save}>
            {t.mixer.save}
          </button>
        </div>
      )}
      {asking && (
        <BottomSheet label={t.mixer.unsaved.title} onClose={() => setAsking(false)}>
          <div className="confirm-delete topic-confirm">
            <h2>{t.mixer.unsaved.title}</h2>
            <p>{t.mixer.unsaved.body}</p>
            <div className="form-actions">
              <button type="button" className="btn btn-secondary" onClick={onLeave}>
                {t.mixer.unsaved.discard}
              </button>
              <button type="button" className="btn btn-primary" onClick={save}>
                {t.mixer.unsaved.save}
              </button>
            </div>
          </div>
        </BottomSheet>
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
 * Gives Learn the topics (where the topic_sets flag is on): the file is read, or taken from where it was kept, before Learn draws its first batch, so the batch is the same the whole day; when
 * the file cannot be read Learn goes on without the topics, as it did before them.
 */
export function WithTopics({ children }: { children: (topics: readonly Topic[] | null) => ReactNode }) {
  const { state } = useTopics()
  if (state.status === 'loading') {
    return (
      <main className="screen">
        <p className="topics-note">{t.loading}</p>
      </main>
    )
  }
  return <>{children(state.status === 'ready' ? state.topics : null)}</>
}

/**
 * The topics screens: the mixer, or one topic's page when `topicId` names one (reached from the mixer). The topics file is asked for here, the first time either opens, so nothing is
 * requested while the flag is off (the screens are never drawn then). A topic that is not in the file (a stale link, a file that changed) is the mixer.
 */
export function TopicsRoute({ data, queue, topicId, onOpenTopic, onOpenLearn, onSaved, onLeave, registerBack, onBack }: { data: UserData; queue: WriteQueue; topicId: string | null; onOpenTopic: (id: string) => void; onOpenLearn: () => void; onSaved: () => void; onLeave: () => void; registerBack: (handler: (() => boolean) | null) => void; onBack?: () => void }) {
  const { state, retry } = useTopics()
  // The mixer's draft lives here, so it is still there when a topic's page is opened from the mixer and closed again; it goes when the person leaves for anywhere else.
  const [draft, setDraft] = useState(data.settings.topicMix)
  const topic = topicId !== null && state.status === 'ready' ? state.topics.find((x) => x.id === topicId) : undefined
  if (topic) return <TopicScreen key={topic.id} topic={topic} data={data} queue={queue} onOpenLearn={onOpenLearn} registerBack={registerBack} onBack={onBack} />
  return <TopicMixer data={data} queue={queue} topics={state} draft={draft} setDraft={setDraft} onRetry={retry} onOpenTopic={onOpenTopic} onSaved={onSaved} onLeave={onLeave} onBack={onBack} registerBack={registerBack} />
}

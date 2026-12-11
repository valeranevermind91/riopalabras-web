import { MIX_STEPS, MIX_USUAL, PHRASE_STEPS, positionOf, topicMixPatch, withPhrase, withPosition } from '../data/topicMix'
import { useTopics } from '../lib/useTopics'
import { strings } from '../strings'
import type { StepProps } from './OnboardingStepBodies'
import { TopicIconSvg } from './Topics'
import { topicName } from './topicsText'

const t = strings.topics

/**
 * The intro's topics step (only where the topic_sets flag is on): "Mark what matters to you". Tapping a topic makes it a priority (the top step of the mixer), tapping it again puts it back in the middle; the
 * question under it is the phrase share, with the same three words as the mixer. Everything is written as it is tapped, like the other steps; Continue also marks the card on Home about the mixer as seen
 * (a person who has just chosen has nothing to be asked).
 */
export function TopicsStep({ settings, saveSetting }: StepProps) {
  const { state, retry } = useTopics()
  const mix = settings.topicMix
  const set = (next: typeof mix) => saveSetting(topicMixPatch(next))
  return (
    <div className="intro-step intro-topics" data-step="topics">
      <h1 className="intro-title">{t.onboarding.title}</h1>
      <p className="intro-text">{t.onboarding.text}</p>
      {state.status === 'loading' && <p className="intro-note">{t.onboarding.loading}</p>}
      {state.status === 'failed' && (
        <>
          <p className="intro-note">{t.onboarding.failed}</p>
          <button type="button" className="btn btn-secondary" onClick={retry}>
            {strings.common.retry}
          </button>
        </>
      )}
      {state.status === 'ready' && (
        <>
          <div className="topic-tiles">
            {state.topics.map((topic) => {
              const on = positionOf(mix, topic.id) === MIX_STEPS - 1
              return (
                <button key={topic.id} type="button" className={on ? 'topic-tile is-on' : 'topic-tile'} aria-pressed={on} onClick={() => set(withPosition(mix, topic.id, on ? MIX_USUAL : MIX_STEPS - 1))}>
                  <span className="mixer-icon" aria-hidden="true">
                    <TopicIconSvg icon={topic.icon} />
                  </span>
                  <span>{topicName(topic)}</span>
                  <span className="topic-tile-star" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8z" />
                    </svg>
                  </span>
                </button>
              )
            })}
          </div>
          <p className="intro-question" id="intro-phrase-question">
            {t.onboarding.phraseQuestion}
          </p>
          <div className="segmented" role="radiogroup" aria-labelledby="intro-phrase-question">
            {Array.from({ length: PHRASE_STEPS }, (_, step) => (
              <button key={step} type="button" role="radio" aria-checked={mix.phrase === step} className={mix.phrase === step ? 'segment is-active' : 'segment'} onClick={() => set(withPhrase(mix, step))}>
                {t.mixer.phraseSteps[step]}
              </button>
            ))}
          </div>
          <p className="intro-caption">{t.mixer.phraseHints[mix.phrase]}</p>
        </>
      )}
    </div>
  )
}

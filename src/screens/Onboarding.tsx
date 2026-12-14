import { useEffect, useMemo, useState } from 'react'
import type { Funnel } from '../data/funnel'
import { hasProgress } from '../data/hints'
import { finishOnboardingPatch } from '../data/onboarding'
import { savePlacement } from '../data/placement'
import { saveSetting, stepDailyLimit } from '../data/settingsActions'
import type { UserData } from '../data/useUserData'
import type { WriteQueue } from '../data/writeQueue'
import { haptic } from '../lib/telegram'
import { strings } from '../strings'
import { HowItWorks } from './HowItWorks'
import { STEPS, type StepProps } from './onboardingSteps'

const t = strings.onboarding

interface OnboardingProps {
  data: UserData
  queue: WriteQueue
  /**
   * `first`: the account's first open, shown instead of Home; there is nowhere to go back to from step 1, and finishing writes
   * `onboarding_done`. `replay`: opened from Settings; Back from step 1 and finishing both leave to Settings, and nothing the
   * user has set is reset (every step opens with the current values).
   */
  mode: 'first' | 'replay'
  /** Leaves the intro (replay: back to Settings). Called after finishing and from step 1's Back. */
  onExit?: () => void
  /** Lets Telegram's back button (or the in-page one) step back through the intro. */
  registerBack?: (handler: (() => boolean) | null) => void
  /** The topic_sets flag is on: the intro has a step about the topics. */
  topicsOn?: boolean
  /** Counts how far a new person gets (data/funnel.ts). A replay counts nothing. */
  funnel?: Funnel | null
}

/** Where a step puts its own back handler (set by the step, run by the intro's back button). */
function createBackSlot() {
  let handler: (() => boolean) | null = null
  return {
    set: (next: (() => boolean) | null) => {
      handler = next
    },
    run: () => handler?.() ?? false,
  }
}

/** Seven steps, forward and back, with a progress indicator. Settings written in a step apply at once, as in Settings. */
export function Onboarding({ data, queue, mode, onExit, registerBack, topicsOn = false, funnel }: OnboardingProps) {
  const steps = useMemo(() => STEPS.filter((s) => s.id !== 'topics' || topicsOn), [topicsOn])
  const [step, setStep] = useState(0)
  const [showHow, setShowHow] = useState(false)
  const deps = { getSettings: data.getSettings, applySettings: data.applySettings, queue }
  const last = step === steps.length - 1
  const canGoBack = step > 0 || mode === 'replay'

  const stepId = steps[step].id
  useEffect(() => {
    if (mode !== 'first' || !funnel) return
    if (!hasProgress(data.words)) funnel.begin() // an old account that never finished the intro is not a new person
    funnel.hit(`intro_${stepId}`)
  }, [funnel, mode, stepId, data.words])

  // A step with sets of its own (the placement test) takes the back button before the intro steps back.
  const [stepBack] = useState(createBackSlot)
  const props: StepProps = {
    settings: data.settings,
    words: data.words,
    savePlacement: (result) => savePlacement(result, { getSettings: data.getSettings, applyHidden: data.applyHidden, applySettings: data.applySettings, queue }),
    advance: () => advance(),
    retreat: () => back(),
    interceptBack: (handler) => {
      stepBack.set(handler)
    },
    saveSetting: (patch) => saveSetting(patch, deps),
    stepGoal: (delta) => {
      if (stepDailyLimit(delta, deps)) haptic('select')
    },
    onHow: () => setShowHow(true),
  }
  const { Body, canContinue, onContinue, ownsFooter } = steps[step]
  const canNext = canContinue ? canContinue(props) : true

  const back = () => {
    if (step > 0) setStep(step - 1)
    else if (mode === 'replay') onExit?.()
  }
  const next = () => {
    if (!canNext) return
    onContinue?.({ ...props, settings: data.getSettings() }) // the latest settings: a second tap finds what the first one wrote
    advance()
  }
  const advance = () => {
    if (!last) {
      haptic('tap')
      setStep(step + 1)
      return
    }
    // Finishing writes `onboarding_done: true` once (it reads the latest settings, so a second tap finds it already there).
    const patch = finishOnboardingPatch(data.getSettings())
    if (patch) saveSetting(patch, deps)
    haptic('success')
    if (mode === 'first') funnel?.hit('intro_done')
    onExit?.()
  }

  // Telegram's back button steps back through the intro; from step 1 a replay leaves (the app takes it to Settings), a first run stays.
  useEffect(() => {
    if (!registerBack) return
    registerBack(() => {
      if (stepBack.run()) return true
      if (showHow) {
        setShowHow(false)
        return true
      }
      if (step > 0) {
        setStep(step - 1)
        return true
      }
      return mode === 'first'
    })
    return () => registerBack(null)
  }, [registerBack, showHow, step, mode, stepBack])

  if (showHow) return <HowItWorks onBack={() => setShowHow(false)} />

  return (
    <main className="screen fill onboarding" data-mode={mode}>
      <div className="intro-progress">
        <span>{t.stepOf(step + 1, steps.length)}</span>
        <div className="bar" role="progressbar" aria-label={t.progress} aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1}>
          <div className="bar-fill" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
        </div>
      </div>

      <div className="intro-body">
        <Body {...props} />
      </div>

      {!ownsFooter && (
      <div className="intro-footer">
        {canGoBack ? (
          <button type="button" className="btn btn-secondary" onClick={back}>
            {t.back}
          </button>
        ) : (
          <span aria-hidden="true" />
        )}
        <button type="button" className="btn btn-primary" disabled={!canNext} onClick={next}>
          {last ? t.done : t.continue}
        </button>
      </div>
      )}
    </main>
  )
}

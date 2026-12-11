import { hintSeenPatch } from '../data/hints'
import type { StepProps } from './OnboardingStepBodies'

/** Continue: the card on Home that asks people to set up their topics is not for someone who just did. */
export const topicsStepDone = ({ settings, saveSetting }: Pick<StepProps, 'settings' | 'saveSetting'>): void => {
  const patch = hintSeenPatch(settings, 'topics-card')
  if (patch) saveSetting(patch)
}

import { useSyncExternalStore } from 'react'
import { type FeatureFlag } from '../data/featureFlags'

// The flags that are on for this person, held for the session. One request at the start (App asks when the person is known), the answer kept, nothing refetched: a flag flipped
// in the meantime is seen at the next open. Until the answer is there, and when it never comes, every flag is off.

export type FlagStatus = 'idle' | 'loading' | 'ready' | 'failed'

export interface FlagSnapshot {
  readonly status: FlagStatus
  readonly flags: ReadonlySet<string>
}

const NONE: FlagSnapshot = { status: 'idle', flags: new Set() }

export function createFlagStore() {
  let snapshot: FlagSnapshot = NONE
  let loadedFor: string | null = null
  let generation = 0
  const listeners = new Set<() => void>()
  const set = (next: FlagSnapshot) => {
    snapshot = next
    for (const listener of [...listeners]) listener()
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /**
     * Asks once for this person (`userId` is only the key for "already asked": the same person is not asked again, a different one clears the old answer first). A failure is
     * "all off" and never throws. A late answer for a person who has since left is dropped.
     */
    async load(userId: string, ask: () => Promise<ReadonlySet<string>>) {
      if (loadedFor === userId) return
      loadedFor = userId
      const mine = ++generation
      set({ status: 'loading', flags: new Set() })
      let next: FlagSnapshot
      try {
        next = { status: 'ready', flags: await ask() }
      } catch {
        next = { status: 'failed', flags: new Set() }
      }
      if (mine === generation) set(next)
    },
    /** The person left (signed out): nothing is on. */
    clear() {
      loadedFor = null
      generation++
      if (snapshot !== NONE) set(NONE)
    },
    /** Whether a flag is on: only when the answer is in and names it. */
    isOn: (name: string) => snapshot.status === 'ready' && snapshot.flags.has(name),
  }
}

/** The app's one store. */
export const flagStore = createFlagStore()

/** Whether `name` is on for the signed-in person: false while the answer is on its way, when it failed, and for a flag the server does not know. */
export function useFlag(name: FeatureFlag): boolean {
  return useSyncExternalStore(flagStore.subscribe, () => flagStore.isOn(name), () => false)
}

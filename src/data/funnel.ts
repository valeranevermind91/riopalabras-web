import type { SupabaseClient } from '@supabase/supabase-js'
import type { StorageLike } from './queueStore'

// Where new people stop between the first open and the end of the first lesson. The server keeps one number per day and step (sql/funnel_steps.sql): no user id, no text.
// So that a number means people and not taps, the device remembers which steps it has already counted, and counts only for someone who was new when the intro opened:
// an account that has been learning for a month and finishes another batch is not at any step of this.

/** Every step there is, in the order a new person meets them. The database accepts these and nothing else (a test holds the two lists together). */
export const FUNNEL_STEPS = [
  'intro_language',
  'intro_about',
  'intro_inside',
  'intro_translation',
  'intro_placement',
  'intro_goal',
  'intro_topics',
  'intro_pronunciation',
  'intro_done',
  'start_shown',
  'learn_first_card',
  'learn_batch_done',
  'offer_shown',
  'offer_yes',
  'offer_time',
  'offer_no',
] as const

export type FunnelStep = (typeof FUNNEL_STEPS)[number]

export const FUNNEL_PREFIX = 'riopalabras.funnel.v1.'

export interface Funnel {
  /** The intro opened for someone who has learned nothing yet: from now on this device counts their steps. Safe to call again. */
  begin(): void
  /** Counts a step once. Does nothing for someone who did not begin on this device. */
  hit(step: FunnelStep): void
}

/** Adds one to a step on the server; false when it did not arrive. */
export const funnelSender =
  (client: Pick<SupabaseClient, 'rpc'>) =>
  async (step: FunnelStep): Promise<boolean> => {
    const { error } = await client.rpc('funnel_hit', { p_step: step })
    return !error
  }

interface Stored {
  counted: string[]
  /** Reached, and not yet confirmed by the server: sent again at the next step or the next start. */
  waiting: FunnelStep[]
}

function deviceStorage(): StorageLike | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/** Nothing here is awaited and nothing throws: a count is worth less than any part of the lesson it counts. Without storage nothing is counted, as nothing could be counted once. */
export function createFunnel(userId: string, send: (step: FunnelStep) => Promise<boolean>, storage: StorageLike | null = deviceStorage()): Funnel {
  const key = `${FUNNEL_PREFIX}${userId}`
  const sending = new Set<FunnelStep>()

  const load = (): Stored | null => {
    try {
      const raw = storage?.getItem(key)
      if (!raw) return null
      const parsed = JSON.parse(raw) as Partial<Stored> | null
      return {
        counted: Array.isArray(parsed?.counted) ? parsed.counted : [],
        waiting: Array.isArray(parsed?.waiting) ? parsed.waiting.filter((s) => FUNNEL_STEPS.includes(s)) : [],
      }
    } catch {
      return null
    }
  }
  const save = (stored: Stored): boolean => {
    try {
      if (!storage) return false
      storage.setItem(key, JSON.stringify(stored))
      return true
    } catch {
      return false
    }
  }

  const flush = () => {
    for (const step of load()?.waiting ?? []) {
      if (sending.has(step)) continue
      sending.add(step)
      void send(step)
        .then((arrived) => {
          const now = load()
          if (arrived && now) save({ counted: [...now.counted, step], waiting: now.waiting.filter((s) => s !== step) })
        })
        .catch(() => {
          // no network: it stays waiting
        })
        .finally(() => sending.delete(step))
    }
  }

  flush() // what an earlier run could not send

  return {
    begin() {
      if (!load()) save({ counted: [], waiting: [] })
    },
    hit(step) {
      const stored = load()
      if (!stored) return
      if (!stored.counted.includes(step) && !stored.waiting.includes(step) && !save({ ...stored, waiting: [...stored.waiting, step] })) return
      flush()
    },
  }
}

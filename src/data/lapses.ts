import type { SupabaseClient } from '@supabase/supabase-js'
import { REVIEW_LOG_TABLE } from './reviewLog'

// How often a word has been forgotten, from the review log: the word's own progress row keeps no such count. A lapse is a sitting in which the word was rated Again,
// counted once however many rows that sitting has (the log of earlier versions also holds a row for each «Еще раз» on a word that was back).

/** From this many lapses on, the word that is back after an Again asks whether to keep it. */
export const LEECH_LAPSES = 4

export interface LapseRow {
  es_word: string
  session_id: string | null
}

/** For each word, in how many sittings other than this one it was rated Again. A row with no session is a sitting of its own. */
export function earlierLapses(rows: readonly LapseRow[], currentSessionId: string | null): ReadonlyMap<string, number> {
  const sittings = new Map<string, Set<string | number>>()
  rows.forEach((row, i) => {
    if (row.session_id !== null && row.session_id === currentSessionId) return
    const seen = sittings.get(row.es_word) ?? new Set<string | number>()
    sittings.set(row.es_word, seen.add(row.session_id ?? i))
  })
  return new Map([...sittings].map(([word, seen]) => [word, seen.size]))
}

/** The count to ask about, on a word just rated Again that had `earlier` lapses before this sitting; null while it is not yet a leech. */
export const leechCount = (earlier: number): number | null => (earlier + 1 >= LEECH_LAPSES ? earlier + 1 : null)

/** Reads the Again rows of the given words. The user sees only their own rows (row level security); the filter on user_id is for the index. Throws on failure. */
export function createLapseReader(client: SupabaseClient, userId: string) {
  return async (esWords: readonly string[]): Promise<readonly LapseRow[]> => {
    const { data, error } = await client.from(REVIEW_LOG_TABLE).select('es_word, session_id').eq('user_id', userId).eq('mode', 'review').eq('rating', 1).in('es_word', [...esWords])
    if (error) throw error
    return (data ?? []) as LapseRow[]
  }
}

export type LapseReader = ReturnType<typeof createLapseReader>

import { useCallback, useEffect, useRef } from 'react'
import { earlierLapses, type LapseReader } from '../data/lapses'

/**
 * How often each word of a Review sitting had been forgotten before it. Read once, as the sitting starts, so that it is there by the time a word is back; nothing waits
 * for it, and a read that fails (offline, refused) leaves every word at zero. Returns the count for a word, as known at the moment of asking.
 */
export function useEarlierLapses(read: LapseReader | null | undefined, words: readonly { esWord: string }[], sessionId: string | null) {
  const counts = useRef<ReadonlyMap<string, number>>(new Map())
  useEffect(() => {
    counts.current = new Map()
    if (!read || words.length === 0) return
    let stale = false
    read(words.map((w) => w.esWord)).then(
      (rows) => {
        if (!stale) counts.current = earlierLapses(rows, sessionId)
      },
      () => {},
    )
    return () => {
      stale = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per sitting: a word queued again is already among its words
  }, [read, sessionId])
  return useCallback((esWord: string) => counts.current.get(esWord) ?? 0, [])
}

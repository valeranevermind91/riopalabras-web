import { useCallback, useEffect, useState } from 'react'
import { fetchTopics, type Topic } from '../data/topics'

// The topics file, read once per session when a topics screen first opens (so when the topic_sets flag is off nothing is ever requested) and kept: leaving and coming back does not ask again.
// A failed read is not kept, so Retry asks again.

export type TopicsState = { status: 'loading' } | { status: 'ready'; topics: readonly Topic[] } | { status: 'failed' }

let loaded: readonly Topic[] | null = null
let inflight: Promise<readonly Topic[] | null> | null = null

/** For tests: forget what was read. */
export function resetTopicsCache(): void {
  loaded = null
  inflight = null
}

export function useTopics(load: () => Promise<readonly Topic[] | null> = fetchTopics): { state: TopicsState; retry: () => void } {
  const [state, setState] = useState<TopicsState>(() => (loaded ? { status: 'ready', topics: loaded } : { status: 'loading' }))
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (loaded) return
    let cancelled = false
    const asked = (inflight ??= load())
    void asked.then((topics) => {
      if (inflight === asked) inflight = null
      if (topics) loaded = topics
      if (!cancelled) setState(topics ? { status: 'ready', topics } : { status: 'failed' })
    })
    return () => {
      cancelled = true
    }
  }, [attempt, load])
  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])
  return { state, retry }
}

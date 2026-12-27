import { useMemo, useSyncExternalStore } from 'react'
import { newsFor, WHATS_NEW, type NewsEntry } from '../data/whatsNew'
import { flagStore } from './featureFlags'
import { useLanguage } from './language'

/**
 * The "What's new" entries this person may see: an entry that names a feature flag is there only while that flag is on for them, and one that names a language only while
 * the interface is in it (src/data/whatsNew.ts newsFor). Every
 * place that lists the entries or counts them for the dot (Home's gear, Settings, the What's new screen) takes them from here, so a flagged entry never shows, never
 * lights a dot and is never marked as seen for someone who cannot see the feature yet.
 */
export function useNews(entries: readonly NewsEntry[] = WHATS_NEW): readonly NewsEntry[] {
  const snapshot = useSyncExternalStore(flagStore.subscribe, flagStore.getSnapshot, flagStore.getSnapshot)
  const language = useLanguage()
  return useMemo(() => newsFor(entries, (flag) => snapshot.status === 'ready' && snapshot.flags.has(flag), language), [entries, snapshot, language])
}

import { wordKey } from './words'

// Other names for a dictionary word, found but never taught: a real word that the card does not lead with. «chancho» is «cerdo» (mostly Argentine; in Uruguay the everyday word
// is cerdo, so the card says cerdo), and a person who types or says chancho must still find the word, and must not add it a second time as their own.
//
// public/word_aliases.json: { v: 1, e: { alias: dictionary word } }. An alias is found by the Words search, by the duplicate check of "Add a word" and by the bot's lookup (the proxy
// reads the same file); it is never shown on a card, never the headword, never a Cloze answer, and it is not a Rioplatense form (no overlay entry, no region, no pill).

/** The aliases as { dictionary word's key -> [alias, ...] }, or null when this is not the file. Malformed entries, and an alias equal to its own word, are skipped. */
export function parseWordAliases(raw: unknown): ReadonlyMap<string, readonly string[]> | null {
  if (!raw || typeof raw !== 'object') return null
  const file = raw as Record<string, unknown>
  if (file.v !== 1 || !file.e || typeof file.e !== 'object' || Array.isArray(file.e)) return null
  const map = new Map<string, string[]>()
  for (const [alias, target] of Object.entries(file.e)) {
    if (typeof target !== 'string' || alias.trim() === '' || target.trim() === '') continue
    const key = wordKey(target)
    if (wordKey(alias) === key) continue
    const list = map.get(key) ?? []
    if (!list.includes(alias.trim())) list.push(alias.trim())
    map.set(key, list)
  }
  return map
}

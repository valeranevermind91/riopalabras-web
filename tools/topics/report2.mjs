import fs from 'node:fs'
import { ROOT } from '../gender/lib.mjs'
import { TOPICS } from './topics.mjs'
const { verdict, kept } = JSON.parse(fs.readFileSync(`${ROOT}/tools/topics/out/judged.json`, 'utf8'))
const tags = JSON.parse(fs.readFileSync(`${ROOT}/tools/topics/out/tags.json`, 'utf8'))
const words = JSON.parse(fs.readFileSync(`${ROOT}/public/words_enriched.json`, 'utf8'))
const by = new Map(words.map((w) => [w.es_word, w]))
console.log('words with a topic after judge:', Object.keys(kept).length, ' in 2+:', Object.values(kept).filter((v) => v.length > 1).length)
for (const t of TOPICS) {
  const before = Object.values(tags).filter((v) => v.includes(t.id)).length
  const ws = Object.entries(kept).filter(([, v]) => v.includes(t.id)).map(([k]) => by.get(k)).sort((a, b) => a.rank - b.rank)
  const dropped = Object.entries(verdict).filter(([k, v]) => k.endsWith('\t' + t.id) && v !== 'core').map(([k]) => k.split('\t')[0])
  const nNew = ws.filter((w) => w.rank > 1500).length
  console.log(`${t.id}: ${before} -> ${ws.length} (rank>1500: ${nNew}) dropped e.g. ${dropped.slice(0, 8).join(', ')}`)
}

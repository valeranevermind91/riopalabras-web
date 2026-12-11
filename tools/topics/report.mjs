import fs from 'node:fs'
import { ROOT } from '../gender/lib.mjs'
import { TOPICS } from './topics.mjs'
const tags = JSON.parse(fs.readFileSync(`${ROOT}/tools/topics/out/tags.json`, 'utf8'))
const words = JSON.parse(fs.readFileSync(`${ROOT}/public/words_enriched.json`, 'utf8'))
const by = new Map(words.map((w) => [w.es_word, w]))
const entries = Object.entries(tags)
console.log('words', entries.length, 'tagged', entries.filter(([, v]) => v.length).length)
const multi = entries.filter(([, v]) => v.length > 1).length
console.log('in 2+ topics', multi)
for (const t of TOPICS) {
  const ws = entries.filter(([, v]) => v.includes(t.id)).map(([k]) => by.get(k)).sort((a, b) => a.rank - b.rank)
  const pos = {}
  for (const w of ws) pos[w.pos] = (pos[w.pos] || 0) + 1
  console.log(`\n${t.id} (${t.ru}): ${ws.length}  pos ${JSON.stringify(pos)}  median rank ${ws[Math.floor(ws.length / 2)]?.rank}`)
  console.log('  ' + ws.slice(0, 12).map((w) => w.es_word).join(', ') + ' … ' + ws.slice(-8).map((w) => w.es_word).join(', '))
}

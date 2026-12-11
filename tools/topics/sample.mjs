import fs from 'node:fs'
import { ROOT } from '../gender/lib.mjs'
import { TOPICS } from './topics.mjs'
const tags = JSON.parse(fs.readFileSync(`${ROOT}/tools/topics/out/tags.json`, 'utf8'))
const words = JSON.parse(fs.readFileSync(`${ROOT}/public/words_enriched.json`, 'utf8'))
const by = new Map(words.map((w) => [w.es_word, w]))
let s = 12345
const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
for (const t of TOPICS) {
  const ws = Object.entries(tags).filter(([, v]) => v.includes(t.id)).map(([k]) => by.get(k))
  const pick = ws.map((w) => [rnd(), w]).sort((a, b) => a[0] - b[0]).slice(0, 10).map(([, w]) => `${w.es_word} (${w.ru_translation.split(',')[0]})`)
  console.log(`${t.id}: ${pick.join('; ')}`)
}

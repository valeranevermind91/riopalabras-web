// Hand corrections after the owner's review (run after `rank`/`one-topic`, before finalize.mjs; idempotent).
//   in:  «cortado» in «Кафе и ресторан» (the phrase «un cortado» is a plain name, so it moves to the word list); the six words added to the dictionary on 2026-12-10 go to their topics:
//        picada (cafe), laburo and aguinaldo (work), calefón (housing), rambla and termo (leisure)
// The four slang words the owner dropped as loose (Bravo, tirado, plomo, colgado) are left out in finalize.mjs (EXCLUDE), without a refill.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, loadData } from '../gender/lib.mjs'

const file = path.join(ROOT, 'tools', 'topics', 'out', 'ranked.json')
const ranked = JSON.parse(fs.readFileSync(file, 'utf8'))
const by = new Map(loadData().words.map((w) => [w.es_word, w]))
const rankOf = (w) => 1 - Math.log(w.rank) / Math.log(4743)
const IN = { cafe: { cortado: 10, picada: 10 }, work: { laburo: 10, aguinaldo: 10 }, housing: { calefón: 10 }, leisure: { rambla: 10, termo: 10 } }
for (const [topic, words] of Object.entries(IN)) {
  for (const [word, usefulness] of Object.entries(words)) {
    const w = by.get(word)
    if (!w) throw new Error(`not in the dictionary: ${word}`)
    let row = ranked[topic].find((r) => r.word === word)
    if (!row) ranked[topic].push((row = { word, ru: w.ru_translation, rank: w.rank, vulgar: false }))
    Object.assign(row, { usefulness, score: usefulness + 2 * rankOf(w), native: 'use', hand: true })
  }
  ranked[topic].sort((a, b) => b.score - a.score)
}
fs.writeFileSync(file, JSON.stringify(ranked, null, 1))
console.log('in: ' + Object.entries(IN).map(([t, ws]) => `${t}: ${Object.keys(ws).join(', ')}`).join('; '))

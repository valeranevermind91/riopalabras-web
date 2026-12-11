// Hand corrections to the flash-lite ranking of «Спорт и спортзал», applied to ranked.json (run after `one-topic.mjs sport`, before finalize.mjs).
//   in:  piscina (the check called it Peninsular; Uruguay says piscina, Argentina says pileta), nadar (swimming was asked for), carrera and socio (the tagger missed them)
//   out: picado (here a kickabout, but the dictionary card teaches only "angry / chopped / spoiled"; the sense is a phrase instead), mes, mochila, sed (weakest in the list)
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, loadData } from '../gender/lib.mjs'

const file = path.join(ROOT, 'tools', 'topics', 'out', 'ranked.json')
const ranked = JSON.parse(fs.readFileSync(file, 'utf8'))
const by = new Map(loadData().words.map((w) => [w.es_word, w]))
const rankOf = (w) => 1 - Math.log(w.rank) / Math.log(4743)
const IN = { piscina: 9, nadar: 8, carrera: 8, socio: 8 }
const OUT = ['picado', 'mes', 'mochila', 'sed']
const rows = ranked.sport
for (const [word, usefulness] of Object.entries(IN)) {
  const w = by.get(word)
  if (!w) throw new Error(`not in the dictionary: ${word}`)
  let row = rows.find((r) => r.word === word)
  if (!row) rows.push((row = { word, ru: w.ru_translation, rank: w.rank, vulgar: false }))
  Object.assign(row, { usefulness, score: usefulness + 2 * rankOf(w), native: 'use', hand: true })
}
for (const word of OUT) Object.assign(rows.find((r) => r.word === word), { native: 'rare', hand: true })
rows.sort((a, b) => b.score - a.score)
fs.writeFileSync(file, JSON.stringify(ranked, null, 1))
console.log(`in: ${Object.keys(IN).join(', ')}; out: ${OUT.join(', ')}`)

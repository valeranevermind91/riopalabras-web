// Topic sets, step 6 (no model calls): the capped lists from ranked.json. `node tools/topics/finalize.mjs` -> tools/topics/out/capped.json
// The best 60 of a topic are the ones the native check saw. The list is those the check passed (not vulgar, usefulness 6+, not an abbreviation), one entry per word the APP SHOWS (the app
// shows the Rioplatense form: coche and carro are both «auto», cigarro and cigarrillo both «pucho»), best first, as many as scored 8+ for usefulness, never fewer than 30 or more than 40.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, loadData, displayed } from '../gender/lib.mjs'

const OUT = path.join(ROOT, 'tools', 'topics', 'out')
const MIN = 30
const MAX = 40
const ranked = JSON.parse(fs.readFileSync(path.join(OUT, 'ranked.json'), 'utf8'))
const ctx = loadData()
const by = new Map(ctx.words.map((w) => [w.es_word, w]))
const capped = {}
const detail = {}
// «Отдых, мате и погода» keeps none of the words «Спорт и спортзал» has (the owner's choice), and is filled up to MAX from its own next-ranked words. So sport is made first.
const NOT_FROM = { leisure: 'sport' }
// Left out by the owner after the review (loose slang), and not replaced by the next-ranked words.
const EXCLUDE = { slang: new Set(['bravo', 'tirado', 'plomo', 'colgado']) }
const order = Object.keys(ranked).sort((a, b) => (a in NOT_FROM) - (b in NOT_FROM))
for (const topic of order) {
  const rows = ranked[topic]
  const best = rows.filter((r) => !r.vulgar && r.usefulness >= 6).slice(0, 60)
  const taken = new Set((detail[NOT_FROM[topic]] ?? []).map((r) => r.shown.toLowerCase()))
  const seen = new Set(taken)
  if (topic === 'leisure') seen.add('campeón') // a sport word that the sport list does not hold
  const clean = []
  for (const r of best) {
    const w = by.get(r.word)
    const shown = displayed(w, ctx).headword || w.es_word
    if (r.native !== 'use' || /\.|^[A-Z]{2,}$/.test(r.word) || seen.has(shown.toLowerCase())) continue
    seen.add(shown.toLowerCase())
    clean.push({ ...r, shown })
  }
  const strong = clean.filter((r) => r.usefulness >= 8).length
  const list = clean.slice(0, topic in NOT_FROM ? MAX : Math.min(MAX, Math.max(MIN, strong))).filter((r) => !EXCLUDE[topic]?.has(r.shown.toLowerCase()))
  capped[topic] = list.map((r) => r.word)
  detail[topic] = list
  console.log(`${topic}: ${list.length} (from ${clean.length} usable, ${best.length - clean.length} dropped as duplicates or not used)`)
}
fs.writeFileSync(path.join(OUT, 'capped.json'), JSON.stringify(capped, null, 1))
fs.writeFileSync(path.join(OUT, 'capped-detail.json'), JSON.stringify(detail, null, 1))

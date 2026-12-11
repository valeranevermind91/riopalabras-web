// Topic sets, step 2: a strict second look at every (word, topic) pair from tag.mjs. `node tools/topics/judge.mjs` -> tools/topics/out/judged.json (gitignored).
// core = a person in that situation would reach for this word; related = loosely associated; no = does not belong. Only core is kept.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, loadData, displayed } from '../gender/lib.mjs'
import { askJson, loadKey, pool, cost } from '../gender/gemini.mjs'
import { TOPICS } from './topics.mjs'

const OUT = path.join(ROOT, 'tools', 'topics', 'out')
const tags = JSON.parse(fs.readFileSync(path.join(OUT, 'tags.json'), 'utf8'))
const ctx = loadData()
const by = new Map(ctx.words.map((w) => [w.es_word, w]))
const hint = new Map(TOPICS.map((t) => [t.id, t.hint]))

const SYSTEM = `You are a strict judge of vocabulary lists for a Russian speaker living in Uruguay. For each line you get a Spanish word with its gloss and one situation. Decide how much the word belongs to a vocabulary list titled with that situation.
- core: someone in that situation would say, hear or read this word there, with this meaning, and a list for the situation would be incomplete without it (supermarket: queso, caja, kilo; doctor: fiebre, receta; renting: alquiler, garantía).
- related: only loosely connected, or a general word that appears everywhere (a generic verb like "tomar", "hacer", "estar", a body part in a transport list, "dinero" in a restaurant list).
- no: does not belong, or the topic applies to a different meaning of the spelling.
Be strict. Judge the gloss given, not other meanings.`
const schema = { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'INTEGER' }, verdict: { type: 'STRING', format: 'enum', enum: ['core', 'related', 'no'] } }, required: ['id', 'verdict'] } }

const pairs = []
for (const [word, ts] of Object.entries(tags)) for (const t of ts) pairs.push({ word, topic: t })
const key = loadKey()
const BATCH = 100
const batches = []
for (let i = 0; i < pairs.length; i += BATCH) batches.push(pairs.slice(i, i + BATCH))
const verdict = {}
await pool(batches, 6, async (batch, b) => {
  const user = batch.map((p, i) => {
    const w = by.get(p.word)
    const d = displayed(w, ctx)
    const shown = d.headword && d.headword !== w.es_word ? `${d.headword} (std: ${w.es_word})` : w.es_word
    return `${i}\t${shown}\t${w.pos}\t${w.en_translation} / ${w.ru_translation}\t${p.topic}: ${hint.get(p.topic)}`
  }).join('\n')
  const out = await askJson({ system: SYSTEM, user: `id\tword\tpos\tgloss\tsituation\n${user}`, schema, key, level: 'low' })
  for (const r of out) if (batch[r.id]) verdict[`${batch[r.id].word}\t${batch[r.id].topic}`] = r.verdict
  process.stdout.write(`batch ${b + 1}/${batches.length}\r`)
})
const kept = {}
for (const p of pairs) if (verdict[`${p.word}\t${p.topic}`] === 'core') (kept[p.word] ||= []).push(p.topic)
fs.writeFileSync(path.join(OUT, 'judged.json'), JSON.stringify({ verdict, kept }, null, 1))
const n = (v) => Object.values(verdict).filter((x) => x === v).length
console.log(`\n${pairs.length} pairs: core ${n('core')}, related ${n('related')}, no ${n('no')}, unjudged ${pairs.length - Object.keys(verdict).length}; cost $${cost().toFixed(3)}`)

// Topic sets, one topic added after the others: the same steps as tag.mjs, judge.mjs and rank.mjs, for one topic only and on gemini-3.5-flash-lite only.
// `node tools/topics/one-topic.mjs sport` -> merges the topic into tools/topics/out/ranked.json (then finalize.mjs makes the lists). Stops if the cost passes $0.50.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, loadData, displayed } from '../gender/lib.mjs'
import { askJson, loadKey, pool, usage, cost, MODEL } from '../gender/gemini.mjs'
import { TOPICS } from './topics.mjs'

const OUT = path.join(ROOT, 'tools', 'topics', 'out')
const topic = TOPICS.find((t) => t.id === process.argv[2])
if (!topic) throw new Error('usage: node tools/topics/one-topic.mjs <topic id>')
const TEACHABLE = new Set(['n', 'v', 'adj', 'adv'])
const VULGAR_GLOSS = /вульг|груб|оскорб|неприлич|уничиж|ругател|презр/i
const ctx = loadData()
const by = new Map(ctx.words.map((w) => [w.es_word, w]))
const shownOf = (w) => {
  const d = displayed(w, ctx)
  return d.headword && d.headword !== w.es_word ? `${d.headword} (std: ${w.es_word})` : w.es_word
}
const key = loadKey()
const ask = async (args) => {
  if (cost() > 0.5) throw new Error(`cost passed $0.50 ($${cost().toFixed(3)}): stopped`)
  return askJson({ key, model: MODEL, ...args })
}
const chunks = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n))

// 1. tag: which dictionary words belong at all (only the ids come back, so the answer is short)
const TAG = `You pick Spanish words that a Russian speaker living in Uruguay would NEED in one everyday situation. The learner reads each word with its gloss.
Situation: ${topic.hint}.
Pick a word ONLY when a person in that situation would actually say, hear or read it there, with the meaning in the gloss. A loose association is not enough; grammar words and generic verbs or adjectives do not count. Most batches have only a few such words, some none.
Answer with the ids of the picked words.`
const found = []
await pool(chunks(ctx.words, 80), 6, async (batch) => {
  const lines = batch.map((w, i) => `${i}\t${shownOf(w)}\t${w.pos}\t${w.en_translation}\t${w.ru_translation}`).join('\n')
  const out = await ask({ system: TAG, user: `id\tword\tpos\tEN\tRU\n${lines}`, schema: { type: 'ARRAY', items: { type: 'INTEGER' } }, level: 'low' })
  for (const i of new Set(out)) if (batch[i] && TEACHABLE.has(batch[i].pos)) found.push(batch[i])
})
found.sort((a, b) => a.rank - b.rank)
console.log(`tagged ${found.length}; $${cost().toFixed(3)}`)

// 2. judge: a strict second look
const JUDGE = `You are a strict judge of vocabulary lists for a Russian speaker living in Uruguay. For each Spanish word and its gloss decide how much it belongs to a list for this situation: ${topic.hint}.
- core: someone in that situation would say, hear or read this word there, with this meaning, and the list would be incomplete without it.
- related: only loosely connected, or a general word that appears everywhere.
- no: does not belong, or the situation applies to a different meaning of the spelling.
Be strict. Judge the gloss given, not other meanings.`
const verdictSchema = (values) => ({ type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'INTEGER' }, verdict: { type: 'STRING', format: 'enum', enum: values } }, required: ['id', 'verdict'] } })
const core = []
await pool(chunks(found, 100), 4, async (batch) => {
  const lines = batch.map((w, i) => `${i}\t${shownOf(w)}\t${w.pos}\t${w.en_translation} / ${w.ru_translation}`).join('\n')
  const out = await ask({ system: JUDGE, user: `id\tword\tpos\tgloss\n${lines}`, schema: verdictSchema(['core', 'related', 'no']), level: 'low' })
  for (const r of out) if (batch[r.id] && r.verdict === 'core') core.push(batch[r.id])
})
core.sort((a, b) => a.rank - b.rank)
console.log(`core ${core.length}; $${cost().toFixed(3)}`)

// 3. rank by usefulness (the prompt of rank.mjs)
const RANK = `You rank vocabulary for a Russian speaker who has just moved to Uruguay (Montevideo) and must cope in everyday life. For one situation you get candidate Spanish words with their glosses. Score each word 1-10 by how useful it is to LEARN FIRST for that situation:
- 9-10: the person will need it almost every time they are in this situation.
- 7-8: needed regularly, a gap if missing.
- 4-6: occasionally useful, or a general word the person will learn anyway.
- 1-3: rare in the situation, too specific, bookish, or only loosely connected.
Judge Uruguayan usage: a word Uruguayans do not use in this situation scores low even if the dictionary lists it. Judge the gloss shown, not other meanings.
Also set vulgar true for any word that is vulgar, obscene, a slur or offensive (such words are left out of the lists).`
const rankSchema = { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'INTEGER' }, score: { type: 'INTEGER' }, vulgar: { type: 'BOOLEAN' } }, required: ['id', 'score', 'vulgar'] } }
const candidates = core.map((w, i) => `${i}\t${shownOf(w)}\t${w.pos}\t${w.en_translation} / ${w.ru_translation}`).join('\n')
const scored = await ask({ system: RANK, user: `Situation: ${topic.ru} (${topic.hint}).\nid\tword\tpos\tgloss\n${candidates}`, schema: rankSchema, level: 'high', maxOutputTokens: 32768 })
const rankOf = (w) => 1 - Math.log(w.rank) / Math.log(4743)
const rows = []
for (const r of scored) {
  const w = core[r.id]
  if (!w || rows.some((x) => x.word === w.es_word)) continue
  const s = Math.min(10, Math.max(1, r.score))
  rows.push({ word: w.es_word, ru: w.ru_translation, rank: w.rank, usefulness: s, vulgar: r.vulgar || VULGAR_GLOSS.test(w.ru_translation), score: s + 2 * rankOf(w) })
}
rows.sort((a, b) => b.score - a.score)

// 4. the native check on the best 60
const NATIVE = `You are a native speaker of Uruguayan Spanish (Montevideo) and a teacher. For each word, shown as a learner sees it, and one situation, say what a Uruguayan really does:
- use: Uruguayans say or hear this word in this situation today, in this meaning.
- spain: it is Peninsular Spanish (or another country's) and a Uruguayan says another word.
- rare: possible but rare or bookish in the situation, or an abbreviation or a mere filler.
Be strict. Judge the form shown (a form shown as X (std: Y) is X).`
const best = rows.filter((r) => !r.vulgar && r.usefulness >= 6).slice(0, 60)
const checkLines = best.map((r, i) => `${i}\t${shownOf(by.get(r.word))}\t${by.get(r.word).en_translation}`).join('\n')
const checked = await ask({ system: NATIVE, user: `Situation: ${topic.ru} (${topic.hint}).\nid\tword\tgloss\n${checkLines}`, schema: verdictSchema(['use', 'spain', 'rare']), level: 'high', maxOutputTokens: 16384 })
best.forEach((r, i) => {
  r.native = checked.find((v) => v.id === i)?.verdict ?? 'rare'
})

const file = path.join(OUT, 'ranked.json')
const ranked = JSON.parse(fs.readFileSync(file, 'utf8'))
ranked[topic.id] = rows
fs.writeFileSync(file, JSON.stringify(ranked, null, 1))
console.log(`ranked ${rows.length}, vulgar ${rows.filter((r) => r.vulgar).length}, 6+ checked ${best.length}, usable ${best.filter((r) => r.native === 'use').length}; calls ${usage.calls}, retries ${usage.retries}, cost $${cost().toFixed(3)}`)

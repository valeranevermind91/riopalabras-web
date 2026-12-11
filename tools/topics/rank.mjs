// Topic sets, step 5: cap every topic's word list. `node tools/topics/rank.mjs` -> tools/topics/out/ranked.json (every candidate with its scores and the native check on the best 60); finalize.mjs turns that into the lists.
// A model scores how useful each word is in the situation for a Russian speaker who lives in Uruguay (1-10) and flags vulgar or offensive words (left out of every list).
// The order is usefulness first, frequency second: score = usefulness + 2 x (1 - ln(rank) / ln(4743)). 
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, loadData, displayed } from '../gender/lib.mjs'
import { askJson, loadKey, pool, usage } from '../gender/gemini.mjs'
import { TOPICS } from './topics.mjs'

const MODEL = 'gemini-3.1-pro-preview'
const OUT = path.join(ROOT, 'tools', 'topics', 'out')
const FINAL = ['supermarket', 'cafe', 'health', 'transport', 'housing', 'bank', 'slang', 'polite', 'work', 'leisure']
const MIN = 30
const MAX = 40
const FLOOR = 6 // a word below this is never listed, even when that leaves a list under MIN
const TEACHABLE = new Set(['n', 'v', 'adj', 'adv'])
const VULGAR_GLOSS = /вульг|груб|оскорб|неприлич|уничиж|ругател|презр/i

const SYSTEM = `You rank vocabulary for a Russian speaker who has just moved to Uruguay (Montevideo) and must cope in everyday life. For one situation you get candidate Spanish words with their glosses. Score each word 1-10 by how useful it is to LEARN FIRST for that situation:
- 9-10: the person will need it almost every time they are in this situation (supermarket: kilo, caja, precio, bolsa; doctor: dolor, receta, fiebre, turno).
- 7-8: needed regularly, a gap if missing.
- 4-6: occasionally useful, or a general word the person will learn anyway.
- 1-3: rare in the situation, too specific, bookish, or only loosely connected.
Judge Uruguayan usage: a word Uruguayans do not use in this situation scores low even if the dictionary lists it. Judge the gloss shown, not other meanings.
Also set vulgar true for any word that is vulgar, obscene, a slur or offensive (such words are left out of the lists).`
const schema = { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'INTEGER' }, score: { type: 'INTEGER' }, vulgar: { type: 'BOOLEAN' } }, required: ['id', 'score', 'vulgar'] } }

const NATIVE_SYSTEM = `You are a native speaker of Uruguayan Spanish (Montevideo) and a teacher. For each word, shown as a learner sees it, and one situation, say what a Uruguayan really does:
- use: Uruguayans say or hear this word in this situation today, in this meaning.
- spain: it is Peninsular Spanish (or another country's) and a Uruguayan says another word (patata/papa, ordenador/computadora, aparcar/estacionar, chaval, guay, ayuntamiento/intendencia).
- rare: possible but rare or bookish in the situation, or an abbreviation or a mere filler.
Be strict. Judge the form shown (a form shown as X (std: Y) is X).`
const nativeSchema = { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'INTEGER' }, verdict: { type: 'STRING', format: 'enum', enum: ['use', 'spain', 'rare'] } }, required: ['id', 'verdict'] } }
const ctx = loadData()
const by = new Map(ctx.words.map((w) => [w.es_word, w]))
const kept = JSON.parse(fs.readFileSync(path.join(OUT, 'judged.json'), 'utf8')).kept
const key = loadKey()
const ranked = {}
const capped = {}
const rankOf = (w) => 1 - Math.log(w.rank) / Math.log(4743)

await pool(TOPICS.filter((t) => FINAL.includes(t.id)), 5, async (t) => {
  const pool_ = Object.entries(kept).filter(([k, v]) => v.includes(t.id) && TEACHABLE.has(by.get(k).pos)).map(([k]) => by.get(k))
  const user = pool_.map((w, i) => {
    const d = displayed(w, ctx)
    const shown = d.headword && d.headword !== w.es_word ? `${d.headword} (std: ${w.es_word})` : w.es_word
    return `${i}\t${shown}\t${w.pos}\t${w.en_translation} / ${w.ru_translation}`
  }).join('\n')
  const out = await askJson({ system: SYSTEM, user: `Situation: ${t.ru} (${t.hint}).\nid\tword\tpos\tgloss\n${user}`, schema, key, level: 'high', model: MODEL, maxOutputTokens: 32768 })
  const rows = []
  for (const r of out) {
    const w = pool_[r.id]
    if (!w) continue
    const score = Math.min(10, Math.max(1, r.score))
    const vulgar = r.vulgar || VULGAR_GLOSS.test(w.ru_translation)
    rows.push({ word: w.es_word, ru: w.ru_translation, rank: w.rank, usefulness: score, vulgar, score: score + 2 * rankOf(w) })
  }
  rows.sort((a, b) => b.score - a.score)
  ranked[t.id] = rows
  // the best 60 are shown to a second reader who is a native speaker: only what a Uruguayan really says in this situation stays
  const best = rows.filter((r) => !r.vulgar && r.usefulness >= FLOOR).slice(0, 60)
  const verdicts = await askJson({
    system: NATIVE_SYSTEM,
    user: `Situation: ${t.ru}.\nid\tword\tgloss\n${best.map((r, i) => { const w = by.get(r.word); const d = displayed(w, ctx); const shown = d.headword && d.headword !== w.es_word ? `${d.headword} (std: ${w.es_word})` : w.es_word; return `${i}\t${shown}\t${w.en_translation}`; }).join('\n')}`,
    schema: nativeSchema, key, level: 'high', model: MODEL, maxOutputTokens: 16384,
  })
  best.forEach((r, i) => { r.native = verdicts.find((v) => v.id === i)?.verdict ?? 'rare' })
  const clean = best.filter((r) => r.native === 'use')
  const strong = clean.filter((r) => r.usefulness >= 8).length
  capped[t.id] = clean.slice(0, Math.min(MAX, Math.max(MIN, strong))).map((r) => r.word)
  process.stdout.write(`${t.id}: ${rows.length} candidates, ${rows.filter((r) => r.vulgar).length} vulgar, ${clean.length} usable, ${strong} scored 8+, list ${capped[t.id].length}\n`)
})
fs.writeFileSync(path.join(OUT, 'ranked.json'), JSON.stringify(ranked, null, 1))
fs.writeFileSync(path.join(OUT, 'capped.json'), JSON.stringify(capped, null, 1))
console.log(`calls ${usage.calls}, retries ${usage.retries}`)

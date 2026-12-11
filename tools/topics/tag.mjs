// Topic sets, step 1: tag every dictionary word with up to three topics. `node tools/topics/tag.mjs [--limit N]` -> tools/topics/out/tags.json (gitignored).
// The key comes from GEMINI_API_KEY or .env.local and is never printed.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT, loadData, displayed } from '../gender/lib.mjs'
import { askJson, loadKey, pool, usage, cost, MODEL } from '../gender/gemini.mjs'
import { TOPICS, IDS } from './topics.mjs'

const OUT = path.join(ROOT, 'tools', 'topics', 'out')
fs.mkdirSync(OUT, { recursive: true })
const limitArg = process.argv.indexOf('--limit')
const limit = limitArg > 0 ? Number(process.argv[limitArg + 1]) : Infinity

const SYSTEM = `You tag Spanish words by the everyday situations in which a Russian speaker living in Uruguay would NEED them. The learner reads each word with its gloss.
Topics:
${TOPICS.map((t) => `- ${t.id}: ${t.hint}`).join('\n')}
Rules:
- Tag a word with a topic ONLY when a person in that situation would actually say, hear or read this word there (supermarket: "queso", "caja"; doctor: "fiebre", "receta"). A loose association is not enough.
- Up to 3 topics per word, strongest first. Most words belong to NO topic: abstract words, grammar words (prepositions, conjunctions, pronouns, auxiliary verbs), and generic common verbs/adjectives get an empty list. Be strict: an empty list is the right answer for roughly two words in three.
- Judge the meaning given by the gloss, not other meanings of the spelling.
- Return one object per entry: id and topics.`
const schema = { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'INTEGER' }, topics: { type: 'ARRAY', items: { type: 'STRING', format: 'enum', enum: IDS } } }, required: ['id', 'topics'] } }

const ctx = loadData()
const all = ctx.words.slice(0, limit)
const key = loadKey()
const BATCH = 80
const batches = []
for (let i = 0; i < all.length; i += BATCH) batches.push(all.slice(i, i + BATCH))
const tags = {}
await pool(batches, 6, async (batch, b) => {
  const user = batch.map((w, i) => {
    const d = displayed(w, ctx)
    const shown = d.headword && d.headword !== w.es_word ? `${d.headword} (std: ${w.es_word})` : w.es_word
    return `${i}\t${shown}\t${w.pos}\t${w.en_translation}\t${w.ru_translation}`
  }).join('\n')
  const out = await askJson({ system: SYSTEM, user: `id\tword\tpos\tEN\tRU\n${user}`, schema, key, level: 'low' })
  for (const r of out) {
    const w = batch[r.id]
    if (w) tags[w.es_word] = [...new Set(r.topics.filter((t) => IDS.includes(t)))].slice(0, 3)
  }
  process.stdout.write(`batch ${b + 1}/${batches.length}\r`)
})
const missing = all.filter((w) => !(w.es_word in tags)).map((w) => w.es_word)
fs.writeFileSync(path.join(OUT, 'tags.json'), JSON.stringify(tags, null, 1))
console.log(`\n${Object.keys(tags).length} tagged, ${missing.length} missing; model ${MODEL}; calls ${usage.calls}, retries ${usage.retries}, cost $${cost().toFixed(3)}`)

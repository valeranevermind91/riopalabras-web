// Topic sets, step 4: a separate, strict native-speaker check of every generated phrase and its example, plus the mechanical checks. `node tools/topics/verify.mjs`
// -> tools/topics/out/candidates.json (what goes on the review sheet) and rejected.json (what was left out, with the reason). Nothing here is shown to a user.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../gender/lib.mjs'
import { askJson, loadKey, pool, usage } from '../gender/gemini.mjs'

// `node tools/topics/verify.mjs <topic>`: that topic only, on gemini-3.5-flash-lite, merged into candidates.json and rejected.json. With no argument: everything, on Pro.
const ONLY = process.argv[2]
const MODEL = ONLY ? 'gemini-3.5-flash-lite' : 'gemini-3.1-pro-preview'
const OUT = path.join(ROOT, 'tools', 'topics', 'out')
const generated = JSON.parse(fs.readFileSync(path.join(OUT, 'phrases.json'), 'utf8'))
const dictionary = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'words_enriched.json'), 'utf8'))

const SYSTEM = `You are a native speaker of Uruguayan Spanish (Montevideo), a language teacher, who also reads Russian. You check phrases written for a Russian learner who lives in Uruguay. For each line decide:
- phrase_verdict: "ok" ONLY if you are sure real Uruguayans say exactly this, in this situation, today, and it is a fixed chunk worth learning whole. "doubtful" if it is more Argentine than Uruguayan, dated, odd, merely a free combination of words, or you hesitate at all. "wrong" if nobody says it, it is Peninsular only, or the meaning is wrong.
- example_ok: true only if the example sentence is natural, correct, shows the phrase in its use, and its English and Russian translations are right and natural (Russian: no ё; a vos/tú phrase addressed to a friend may be translated with ты, a polite phrase with вы, and both are fine: never mark a translation wrong only because of ты versus вы, and never ask for a different one for that reason). Otherwise false, and put a corrected example in fix_* if you can (fix_example must contain the phrase exactly; leave the three fix_ fields empty if the example is fine).
- translation_ok: true only if the ru and en meanings are accurate for the phrase. Otherwise say the right one in fix_ru / fix_en.
- reason: at most 12 words, why not ok. Empty when everything is ok.`
const schema = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      id: { type: 'INTEGER' },
      phrase_verdict: { type: 'STRING', format: 'enum', enum: ['ok', 'doubtful', 'wrong'] },
      example_ok: { type: 'BOOLEAN' },
      translation_ok: { type: 'BOOLEAN' },
      fix_example: { type: 'STRING' },
      fix_example_en: { type: 'STRING' },
      fix_example_ru: { type: 'STRING' },
      fix_ru: { type: 'STRING' },
      fix_en: { type: 'STRING' },
      reason: { type: 'STRING' },
    },
    required: ['id', 'phrase_verdict', 'example_ok', 'translation_ok', 'fix_example', 'fix_example_en', 'fix_example_ru', 'fix_ru', 'fix_en', 'reason'],
  },
}

const items = []
for (const [topic, list] of Object.entries(generated).filter(([t]) => !ONLY || t === ONLY)) for (const x of list) items.push({ topic, ...x })

const norm = (s) => s.normalize('NFC').trim()
const strip = (s) => s.toLowerCase().replace(/[¿¡?!.,;:]/g, '').replace(/\s+/g, ' ').trim()
const dictWords = new Set(dictionary.map((w) => strip(w.es_word)))
const before = (name) => (ONLY ? JSON.parse(fs.readFileSync(path.join(OUT, name), 'utf8')).filter((x) => x.topic !== ONLY) : [])
const kept = before('candidates.json')
const rejected = before('rejected.json')
const mech = []
const seen = new Map(kept.map((x) => [strip(x.phrase), x.topic]))
for (const x of items) {
  x.phrase = norm(x.phrase)
  const words = x.phrase.split(/\s+/).length
  // the form of the phrase in the example: find it ignoring case and the marks around it
  const at = strip(x.example).indexOf(strip(x.phrase))
  let why = null
  if (words < 2 || words > 6) why = `${words} words`
  else if (x.phrase.length > 50) why = 'too long'
  else if (dictWords.has(strip(x.phrase))) why = 'already a dictionary entry'
  else if (seen.has(strip(x.phrase))) why = `duplicate of ${seen.get(strip(x.phrase))}`
  else if (at < 0) why = 'the example does not contain the phrase'
  else if (/ё/i.test(`${x.ru}${x.example_ru}`)) why = 'ё in the Russian'
  if (why) rejected.push({ topic: x.topic, phrase: x.phrase, why })
  else { seen.set(strip(x.phrase), x.topic); mech.push(x) }
}

const key = loadKey()
const BATCH = 28
const batches = []
for (let i = 0; i < mech.length; i += BATCH) batches.push(mech.slice(i, i + BATCH))
await pool(batches, 4, async (batch, b) => {
  const user = batch.map((x, i) => `${i}\t${x.topic}\t${x.phrase}\t${x.en} | ${x.ru}\t${x.example}\t${x.example_en} | ${x.example_ru}`).join('\n')
  const out = await askJson({ system: SYSTEM, user: `id\tsituation\tphrase\tmeaning EN | RU\texample\texample EN | RU\n${user}`, schema, key, level: 'high', model: MODEL, maxOutputTokens: 32768 })
  for (const r of out) if (batch[r.id]) batch[r.id].check = r
  process.stdout.write(`batch ${b + 1}/${batches.length}\n`)
})

const candidates = [...kept]
for (const x of mech) {
  const c = x.check
  if (!c) { rejected.push({ topic: x.topic, phrase: x.phrase, why: 'not checked' }); continue }
  if (c.phrase_verdict !== 'ok') { rejected.push({ topic: x.topic, phrase: x.phrase, why: `${c.phrase_verdict}: ${c.reason}` }); continue }
  const fixed = []
  if (!c.example_ok || !c.translation_ok) {
    const ex = c.fix_example && strip(c.fix_example).includes(strip(x.phrase)) ? c : null
    const needEx = !c.example_ok, needTr = !c.translation_ok
    if ((needEx && !ex) || (needTr && !(c.fix_ru && c.fix_en))) { rejected.push({ topic: x.topic, phrase: x.phrase, why: `no usable fix: ${c.reason}` }); continue }
    if (needEx) { x.example = c.fix_example; x.example_en = c.fix_example_en; x.example_ru = c.fix_example_ru; fixed.push('пример') }
    if (needTr) { x.ru = c.fix_ru; x.en = c.fix_en; fixed.push('перевод') }
  }
  const at = strip(x.example).indexOf(strip(x.phrase))
  if (at < 0 || /ё/i.test(`${x.ru}${x.example_ru}`)) { rejected.push({ topic: x.topic, phrase: x.phrase, why: 'failed again after the fix' }); continue }
  candidates.push({ topic: x.topic, phrase: x.phrase, kind: x.kind, ru: x.ru, en: x.en, example: x.example, example_en: x.example_en, example_ru: x.example_ru, region: x.region, register: x.register, standard: x.standard, note: x.note, fixed: fixed.join(', ') })
}
fs.writeFileSync(path.join(OUT, 'candidates.json'), JSON.stringify(candidates, null, 1))
fs.writeFileSync(path.join(OUT, 'rejected.json'), JSON.stringify(rejected, null, 1))
const per = {}
for (const c of candidates) per[c.topic] = (per[c.topic] || 0) + 1
console.log(`${items.length} generated, ${mech.length} passed the mechanical checks, ${candidates.length} candidates, ${rejected.length} left out; per topic ${JSON.stringify(per)}; calls ${usage.calls}`)

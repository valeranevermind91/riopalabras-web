// Topic sets: a second opinion on where each phrase is used. `node tools/topics/region-check.mjs` -> out/region-check.json (gitignored): for every phrase of source/phrases.json, whether a native of
// Buenos Aires and a native of Montevideo would say it that way (yes / rare / no). It is only a cross-check of the hand-made table in region-review.mjs: nothing is written to the app from it.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../gender/lib.mjs'
import { askJson, loadKey, usage, cost } from '../gender/gemini.mjs'

const phrases = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'topics', 'source', 'phrases.json'), 'utf8'))
const system = `You are a native speaker of Rioplatense Spanish who knows both Buenos Aires (Argentina) and Montevideo (Uruguay) well. For each phrase, say whether people in each place would naturally say it that way in the situation given by the example: "yes" (ordinary there), "rare" (understood but another wording is the usual one), or "no" (not said there, or means something else). Be strict: a word that exists in the dictionary of both countries but is not what people say counts as "rare". Add a very short note (at most 8 words, English) only when the two places differ, naming the other wording.`
const schema = { type: 'ARRAY', items: { type: 'OBJECT', properties: { es: { type: 'STRING' }, argentina: { type: 'STRING', format: 'enum', enum: ['yes', 'rare', 'no'] }, uruguay: { type: 'STRING', format: 'enum', enum: ['yes', 'rare', 'no'] }, note: { type: 'STRING' } }, required: ['es', 'argentina', 'uruguay', 'note'] } }
const user = phrases.map((p) => `- ${p.es} (example: ${p.example})`).join('\n')
const estimate = (system.length + user.length) / 3.5
console.log(`estimate: about ${Math.round(estimate)} input tokens, ${phrases.length * 40} output tokens -> about $${((estimate * 0.3 + phrases.length * 40 * 2.5) / 1e6).toFixed(3)} (flash-lite, one call)`)
const out = await askJson({ system, user, schema, key: loadKey() })
fs.writeFileSync(path.join(ROOT, 'tools', 'topics', 'out', 'region-check.json'), JSON.stringify(out, null, 1))
console.log(`${out.length} answers; ${usage.calls} call(s), ${usage.input} in / ${usage.output} out / ${usage.thoughts} thinking tokens, cost $${cost().toFixed(4)}`)

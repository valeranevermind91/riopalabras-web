// Topic sets: six core Uruguayan words the dictionary did not have (ómnibus already shows as the card of «autobús»). `node tools/topics/add-words.mjs` -> out/new-words.json (a draft to check by hand, then apply-words.mjs).
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../gender/lib.mjs'
import { askJson, loadKey, usage, cost } from '../gender/gemini.mjs'

const WORDS = [
  ['laburo', 'work, job (Rioplatense slang for «trabajo»), el laburo'],
  ['aguinaldo', 'the extra month of salary paid in December (and in June/July in Uruguay: «aguinaldo»), el aguinaldo'],
  ['rambla', 'the waterfront promenade of Montevideo, la rambla'],
  ['calefón', 'the water heater of a Uruguayan home, el calefón'],
  ['termo', 'the thermos flask carried for mate, el termo'],
  ['picada', 'a platter of cold cuts, cheese and snacks to share, la picada'],
]
const system = `You write dictionary entries for «Riopalabras», an app that teaches Rioplatense/Uruguayan Spanish to Russian speakers living in Uruguay. For each word give: pos "n"; en_translation (short, 1-4 words, plain English, a clarifying bracket allowed like "mate (drink)"); ru_translation (short, 1-4 words; Russian spelled with е, never ё; a clarifying bracket allowed); example_sentence: ONE natural Uruguayan sentence of 9-16 words that uses the word exactly as written (lowercase, singular, no other form) in its everyday sense; example_translation_en and example_translation_ru: natural translations of that sentence (no ё). The sentence must be about daily life in Uruguay and must not contain another Rioplatense-only word. Do not add markup.`
const schema = { type: 'ARRAY', items: { type: 'OBJECT', properties: { es_word: { type: 'STRING' }, pos: { type: 'STRING' }, en_translation: { type: 'STRING' }, ru_translation: { type: 'STRING' }, example_sentence: { type: 'STRING' }, example_translation_en: { type: 'STRING' }, example_translation_ru: { type: 'STRING' } }, required: ['es_word', 'pos', 'en_translation', 'ru_translation', 'example_sentence', 'example_translation_en', 'example_translation_ru'] } }
const user = WORDS.map(([w, d]) => `- ${w}: ${d}`).join('\n')
const out = await askJson({ system, user, schema, key: loadKey() })
fs.writeFileSync(path.join(ROOT, 'tools', 'topics', 'out', 'new-words.json'), JSON.stringify(out, null, 1))
console.log(JSON.stringify(out, null, 1))
console.log(`calls ${usage.calls}, tokens in ${usage.input} out ${usage.output + usage.thoughts}, cost $${cost().toFixed(4)}`)

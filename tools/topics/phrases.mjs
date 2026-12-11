// Topic sets, step 3: new phrases and expressions per topic. `node tools/topics/phrases.mjs` -> tools/topics/out/phrases.json (gitignored), then review-xlsx.py makes the sheet.
// The model is told to leave out whatever it is not sure is said in Uruguay; the owner reviews every line anyway.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../gender/lib.mjs'
import { askJson, loadKey, pool, usage, cost } from '../gender/gemini.mjs'
import { TOPICS } from './topics.mjs'

// `node tools/topics/phrases.mjs <topic>`: that topic only, on gemini-3.5-flash-lite, merged into phrases.json. With no argument: the first ten topics, on Pro.
const ONLY = process.argv[2]
const MODEL = ONLY ? 'gemini-3.5-flash-lite' : 'gemini-3.1-pro-preview' // Pro: the model the example sentences of the Rioplatense overlay were written with
const OUT = path.join(ROOT, 'tools', 'topics', 'out')
const FINAL = ONLY ? [ONLY] : ['supermarket', 'cafe', 'health', 'transport', 'housing', 'bank', 'slang', 'polite', 'work', 'leisure']
const WANT = ONLY ? 30 : 22 // asked for; the sheet keeps the confident ones

const SYSTEM = `You write vocabulary for a Russian speaker who lives in Uruguay (Montevideo) and has to cope in everyday life. For one situation you list the phrases and set expressions that person will really hear and say there.
Rules:
- Spoken Uruguayan Spanish (Río de la Plata): voseo (vos sabés, ¿me podés ayudar?, ¿querés...?), vocabulary a Uruguayan uses (celular, boleto, ómnibus/bondi, mutualista, almacén, tarjeta, yerba, ta, bo, nada que ver). Not Peninsular Spanish.
- Each phrase is 2 to 6 words, at most 50 characters, one fixed chunk a person can learn whole (¿Cuánto sale?, me da un kilo de, no tengo cambio, sacar turno, a lo mejor, ¿me pasás la cuenta?). Not a full sentence unless it is a set formula. No single words.
- Use the form the person would say. Questions keep ¿?, exclamations ¡!.
- Give REAL, natural usage only. If you are not sure a phrase is said that way in Uruguay, do not include it, or set confidence to "low". Do not invent, do not translate word for word from Russian or English.
- kind: "phrase" (an ordinary useful combination), "expression" (a set formula or question), "idiom" (the meaning is not in the words).
- region: "uy" only if typical of Uruguay (or the Río de la Plata and used in Uruguay); "general" if it is ordinary Spanish used in Uruguay as everywhere.
- register: neutral, informal, vulgar, offensive. No slurs and no vulgar phrases at all except as an "informal" flag the learner must know to RECOGNISE (then register "vulgar" and say so in note).
- ru and en: the short natural meaning of the phrase (not a word-for-word gloss), the way a phrasebook gives it.
- example: one natural sentence in the situation that contains the phrase EXACTLY as written in "phrase" (same letters, same accents; the verb may NOT be conjugated differently from the headword, so choose headword forms that work as they stand), and its translations example_en and example_ru. form is the exact text of the phrase inside the sentence.
- standard: the neutral Peninsular/textbook equivalent when it differs (e.g. "coger el autobús" for "tomarse el bondi"), else "".
- note: at most 12 words, in English, only when something needs a warning (regional, vulgar, tricky). Else "".
- Variety: cover the whole situation (asking, answering, problems, paying, small talk in it). No near-duplicates.
Russian must be spelled with е (not ё), natural, and polite register «вы» where a person is addressed.`

const schema = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      phrase: { type: 'STRING' },
      kind: { type: 'STRING', format: 'enum', enum: ['phrase', 'expression', 'idiom'] },
      ru: { type: 'STRING' },
      en: { type: 'STRING' },
      example: { type: 'STRING' },
      example_en: { type: 'STRING' },
      example_ru: { type: 'STRING' },
      form: { type: 'STRING' },
      region: { type: 'STRING', format: 'enum', enum: ['uy', 'general'] },
      register: { type: 'STRING', format: 'enum', enum: ['neutral', 'informal', 'vulgar', 'offensive'] },
      standard: { type: 'STRING' },
      note: { type: 'STRING' },
      confidence: { type: 'STRING', format: 'enum', enum: ['high', 'medium', 'low'] },
    },
    required: ['phrase', 'kind', 'ru', 'en', 'example', 'example_en', 'example_ru', 'form', 'region', 'register', 'standard', 'note', 'confidence'],
  },
}

const key = loadKey()
const topics = TOPICS.filter((t) => FINAL.includes(t.id))
const result = ONLY ? JSON.parse(fs.readFileSync(path.join(OUT, 'phrases.json'), 'utf8')) : {}
await pool(topics, 5, async (t) => {
  const out = await askJson({ system: SYSTEM, user: `Situation: ${t.ru} (${t.hint}).\nGive ${WANT} phrases.`, schema, key, level: 'high', model: MODEL, maxOutputTokens: 32768 })
  result[t.id] = out
  process.stdout.write(`${t.id} ${out.length}\n`)
})
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, 'phrases.json'), JSON.stringify(result, null, 1))
console.log(`calls ${usage.calls}, retries ${usage.retries}, ~cost at flash-lite rates $${cost().toFixed(3)} (the pro model costs several times that)`)

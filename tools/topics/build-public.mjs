// Topic sets: writes public/topics.json from the reviewed sources kept in the repo: source/words.json (the ten-to-forty-word lists per topic) and source/phrases.json (the 171 phrases the owner reviewed).
// `node tools/topics/build-public.mjs` works from a clean checkout (see README.md in this folder for where the sources came from). The app reads the file only when the topic_sets flag is on (src/data/topics.ts); src/data/topics.test.ts checks it against the dictionary.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../gender/lib.mjs'

const SOURCE = path.join(ROOT, 'tools', 'topics', 'source')
const capped = JSON.parse(fs.readFileSync(path.join(SOURCE, 'words.json'), 'utf8'))
const phrases = JSON.parse(fs.readFileSync(path.join(SOURCE, 'phrases.json'), 'utf8'))
const dictionary = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'words_enriched.json'), 'utf8'))
const keys = new Set(dictionary.map((w) => w.es_word))

// the order of the list, the icon, and the names in both languages
const TOPICS = [
  ['supermarket', 'cart', 'Супермаркет и продукты', 'Supermarket and groceries'],
  ['cafe', 'cup', 'Кафе и ресторан', 'Café and restaurant'],
  ['health', 'cross', 'Врач и аптека', 'Doctor and pharmacy'],
  ['transport', 'bus', 'Транспорт и такси', 'Transport and taxi'],
  ['housing', 'house', 'Аренда и дом', 'Renting and home'],
  ['bank', 'bank', 'Банк и документы', 'Bank and paperwork'],
  ['slang', 'chat', 'Разговор и сленг', 'Chat and slang'],
  ['polite', 'hand', 'Вежливость и приветствия', 'Politeness and greetings'],
  ['work', 'briefcase', 'Работа и учеба', 'Work and study'],
  ['leisure', 'sun', 'Отдых, мате и погода', 'Leisure, mate and weather'],
  ['sport', 'dumbbell', 'Спорт и спортзал', 'Sport and gym'],
]
const REGISTERS = new Set(['neutral', 'informal', 'vulgar', 'offensive', 'pejorative'])

const topics = TOPICS.map(([id, icon, ru, en]) => {
  const words = capped[id]
  for (const w of words) if (!keys.has(w)) throw new Error(`${id}: not in the dictionary: ${w}`)
  return {
    id,
    icon,
    ru,
    en,
    words,
    phrases: phrases
      .filter((p) => p.topic === id)
      .map((p) => ({
        es: p.es,
        pos: p.pos,
        ru: p.ru,
        en: p.en,
        example: p.example,
        exampleRu: p.example_ru,
        exampleEn: p.example_en,
        form: p.form,
        region: p.region === 'uy' || p.region === 'ar' ? p.region : null, // "general" is both countries
        register: REGISTERS.has(p.register) ? p.register : null,
      })),
  }
})
const file = path.join(ROOT, 'public', 'topics.json')
fs.writeFileSync(file, JSON.stringify({ v: 1, topics }))
console.log(`${topics.length} topics, ${topics.reduce((n, t) => n + t.words.length, 0)} words, ${topics.reduce((n, t) => n + t.phrases.length, 0)} phrases -> ${file} (${fs.statSync(file).size} bytes)`)

// Topic sets, after the owner's review: the final phrase list from the marked sheet (~/Desktop/topic-sets-review-claude.xlsx, dumped to JSON by phrases-dump.py).
// `node tools/topics/phrases-final.mjs <dump.json>` -> out/phrases-final.json (what the app gets) and out/phrases-log.json (what was done with each of the 223 phrases).
// Rules applied, in this order: «нет» drops; «да, но поправить» applies column M; then the owner's rule, a phrase stays only if its meaning is more than the sum of its words.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../gender/lib.mjs'

const OUT = path.join(ROOT, 'tools', 'topics', 'out')
const rows = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const cands = JSON.parse(fs.readFileSync(path.join(OUT, 'candidates.json'), 'utf8'))
const dictionary = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'words_enriched.json'), 'utf8'))

const TOPIC = {
  'Супермаркет и продукты': 'supermarket', 'Кафе и ресторан': 'cafe', 'Врач и аптека': 'health', 'Транспорт и такси': 'transport', 'Аренда и дом': 'housing',
  'Банк и документы': 'bank', 'Разговор и сленг': 'slang', 'Вежливость и приветствия': 'polite', 'Работа и учеба': 'work', 'Отдых, мате и погода': 'leisure', 'Спорт и спортзал': 'sport',
}
const POS = { фраза: 'phrase', выражение: 'expression', идиома: 'idiom' }

// kept as they are: the meaning is not the sum of the words (a set formula, a verb that is not the obvious one, a word only Uruguay uses)
const KEEP = new Set([2, 4, 5, 6, 7, 10, 12, 13, 16, 17, 18, 19, 20, 22, 23, 24, 25, 26, 27, 28, 31, 34, 36, 37, 38, 39, 44, 46, 47, 48, 49, 50, 51, 53, 54, 55, 56, 58, 60, 61, 62, 64, 65, 66, 67, 68, 69, 71, 72, 73, 74, 75, 76, 80, 81, 82, 83, 85, 86, 87, 88, 89, 90, 91, 92, 93, 95, 96, 98, 99, 102, 103, 105, 107, 108, 109, 110, 111, 112, 113, 116, 117, 118, 119, 120, 121, 124, 125, 126, 128, 129, 132, 136, 139, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 159, 160, 161, 162, 163, 166, 167, 168, 169, 170, 171, 174, 175, 176, 179, 181, 183, 184, 185, 186, 188, 189, 192, 193, 194, 195, 196, 197, 198, 200, 201, 202, 203, 207, 209, 210, 211, 212, 213, 214, 215, 216, 218, 219, 221, 222, 223, 224])

// changed: a column-M fix, or a plain name turned into a real phrase (`why` says which). Fields not listed stay as they were.
const CHANGE = {
  42: { why: 'fix (M)', es: '¿Cobran cubierto?', ru: 'Берете плату за куверт (сервировку)?', en: 'Do you charge a cover?', ex: '¿Cobran cubierto en este restaurante o es sin recargo?', ex_ru: 'В этом ресторане берут плату за куверт или наценки нет?', ex_en: 'Do you charge a cover in this restaurant or is there no surcharge?' },
  59: { why: 'fix (M)', ru: 'есть свободная запись на сегодня?', en: 'is there a free appointment today?', ex_ru: 'Здравствуйте, есть свободная запись на сегодня?', ex_en: 'Hello, is there a free appointment for today?' },
  205: { why: 'moved to «Врач и аптека» (M)', topic: 'health', ru: 'записаться на прием (к врачу)', en: 'to book an appointment', ex: 'Tengo que sacar hora con el médico.', ex_ru: 'Мне нужно записаться к врачу.', ex_en: 'I have to book an appointment with the doctor.' },
  178: { why: 'fix (M): «cobrar líquido»', es: 'cobrar líquido', form: 'cobrás líquido', ru: 'получать на руки', en: 'to take home (net pay)', ex: '¿Cuánto cobrás líquido?', ex_ru: 'Сколько вы получаете на руки?', ex_en: 'How much do you take home?' },
  206: { why: 'fix (M); article dropped', es: 'carné de salud', ru: 'медкнижка (carné de salud)', en: 'health card (carné de salud)' },
  101: { why: 'fix (M)', ru: 'гарантия ANDA (организация-поручитель)', en: 'ANDA guarantee (guarantor institution)', ex: 'Muchos dueños aceptan garantía de ANDA.', ex_ru: 'Многие хозяева принимают гарантию ANDA.', ex_en: 'Many landlords accept an ANDA guarantee.' },
  45: { why: 'fix (M) + prepositional name turned into a sentence', es: 'me atiendo en la mutualista', ru: 'я наблюдаюсь в своей мутуалисте (частная клиника по страховке)', en: 'I go to my mutualista (private health-plan clinic)', ex: 'Mañana me atiendo en la mutualista.', ex_ru: 'Завтра у меня прием в моей мутуалисте.', ex_en: 'Tomorrow I have an appointment at my mutualista.' },
  8: { why: 'plain name turned into a question', es: '¿Tiene cambio de mil?', kind: 'expression', ru: 'У вас есть сдача с тысячи?', en: 'Do you have change for a thousand?' },
  29: { why: 'article dropped: the term is «chivito canadiense»', es: 'chivito canadiense' },
  32: { why: 'article dropped: the term is «cerveza de litro»', es: 'cerveza de litro' },
  30: { why: 'restored; article dropped: the term is «porción de fritas»', es: 'porción de fritas' },
  35: { why: '«a punto» is the phrase (the owner\'s example)', es: 'a punto', ru: 'средней прожарки (о мясе)', en: 'medium (of meat)', ex_en: 'For me, the meat medium, please.' },
  137: { why: 'plain name turned into «es un disparate»', es: 'es un disparate', ru: 'это безумие, это возмутительно', en: 'that is outrageous' },
}

// dropped by the rule (the owner's «да» did not save them): why
const FREE = 'a free combination: the translation is word for word, nothing is learned'
const DROP = {
  3: FREE, 11: FREE, 14: FREE + ' (the column-M fix would not change that)', 33: FREE, 41: 'article + plain name, free combination', 43: 'moved to the word list: «cortado» is a dictionary word (now in the cafe list)',
  52: FREE, 70: FREE, 77: FREE, 84: FREE + ' (the column-M fix would not change that)', 94: 'article + plain name, free combination', 97: FREE, 100: FREE, 104: FREE + ' («abrir una caja de ahorro» is not asked for any more; «caja de ahorro» is the term)', 115: FREE, 122: FREE,
  123: 'column M asked for the phrase «de más», but «de más» is already a dictionary card (the Rioplatense form of «guay») and is in the slang word list',
  131: 'one word and «gracias»', 165: FREE + ' («laburo» is a word now, in the work list)', 177: FREE, 180: FREE, 182: FREE, 187: FREE + ' («rambla» is a word now)', 199: FREE, 204: FREE, 208: FREE, 217: FREE + ' (the column-M fix would not change that)', 220: FREE,
}

const byPhrase = new Map(cands.map((c) => [c.phrase, c]))
const stripMarks = (s) => s.replace(/[¿¡?!,.;:]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
const log = []
const final = []
for (const r of rows) {
  const base = { row: r.row, topic: r.topic, phrase: r.phrase, mark: r.mark }
  if (r.mark === 'нет') { log.push({ ...base, action: 'drop', why: 'owner: нет' + (r.comment ? ` (${r.comment})` : '') }); continue }
  const ch = CHANGE[r.row]
  const keep = KEEP.has(r.row)
  if (!ch && !keep) {
    if (!DROP[r.row]) throw new Error(`no decision for row ${r.row}: ${r.phrase}`)
    log.push({ ...base, action: 'drop', why: DROP[r.row] })
    continue
  }
  if (ch && (keep || DROP[r.row] !== undefined && r.row !== 104)) throw new Error(`row ${r.row} decided twice`)
  const c = byPhrase.get(r.phrase) ?? {}
  const kind = ch?.kind ?? POS[r.kind]
  const e = {
    topic: ch?.topic ?? TOPIC[r.topic],
    es: ch?.es ?? r.phrase,
    pos: kind,
    ru: ch?.ru ?? r.ru,
    en: ch?.en ?? r.en,
    example: ch?.ex ?? r.ex,
    example_ru: ch?.ex_ru ?? r.ex_ru,
    example_en: ch?.ex_en ?? r.ex_en,
    region: c.region ?? (r.where === 'Уругвай' ? 'uy' : 'general'),
    register: c.register ?? 'neutral',
  }
  // the form of the phrase as it stands in the example (the app highlights it): the same words in the same order, with the marks and spaces between them as the example has them
  const words = stripMarks(e.es).split(' ')
  const found = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[¿¡?!,.;:\\s]+'), 'i').exec(e.example)
  const form = found ? found[0] : null
  e.form = ch?.form && e.example.includes(ch.form) ? ch.form : form
  final.push(e)
  log.push({ ...base, action: ch ? (ch.topic ? 'move' : /turned|merged|plain name/.test(ch.why) ? 'convert' : 'fix') : 'keep', why: ch?.why ?? '', result: e.es })
}

// checks
const problems = []
const known = new Map()
for (const w of dictionary) {
  known.set(stripMarks(w.es_word), w.es_word)
  if (w.es_rioplatense) known.set(stripMarks(w.es_rioplatense), w.es_word)
}
const seen = new Set()
for (const e of final) {
  const k = stripMarks(e.es)
  if (!e.form) problems.push(`example lacks the phrase: ${e.es} | ${e.example}`)
  if (known.has(k)) problems.push(`duplicates a dictionary entry: ${e.es} = ${known.get(k)}`)
  if (seen.has(k)) problems.push(`duplicate phrase: ${e.es}`)
  seen.add(k)
  if (!e.ru || !e.en || !e.example || !e.example_ru || !e.example_en) problems.push(`blank field: ${e.es}`)
  if (e.es.split(/\s+/).length > 6) problems.push(`too long: ${e.es}`)
  if (/ё/.test(JSON.stringify(e))) problems.push(`ё in: ${e.es}`)
}
fs.writeFileSync(path.join(OUT, 'phrases-final.json'), JSON.stringify(final, null, 1))
fs.writeFileSync(path.join(OUT, 'phrases-log.json'), JSON.stringify(log, null, 1))
const per = {}
for (const e of final) per[e.topic] = (per[e.topic] ?? 0) + 1
console.log('final', final.length, per)
console.log('actions', log.reduce((a, l) => ((a[l.action] = (a[l.action] ?? 0) + 1), a), {}))
console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'no problems')

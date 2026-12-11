// Topic sets: where each phrase is used, reviewed by hand for both countries (the app is for Uruguay AND Argentina). `node tools/topics/region-review.mjs` edits source/phrases.json in place (it is idempotent),
// then `node tools/topics/build-public.mjs` rebuilds public/topics.json. In the file "general" is what the app shows as "both countries" (region null) and "uy" is "Uruguay only".
// The rule: "uy" only where Argentina does not say it (a Uruguayan institution, thing or word: UTE, OSE, cédula, ANDA, ómnibus, hora for an appointment, «ta»); "general" only where Argentina says it too.
// out/region-check.json (region-check.mjs, flash-lite) was a cross-check only: it says "yes" to almost everything, so the table below is the hand-made decision.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../gender/lib.mjs'

const file = path.join(ROOT, 'tools', 'topics', 'source', 'phrases.json')
const phrases = JSON.parse(fs.readFileSync(file, 'utf8'))

/** Rioplatense, said in Buenos Aires as in Montevideo: shown as "both countries". */
const BOTH = [
  '¿Cuánto sale?', 'en un pago', 'está re caro', 'pedir fiado', 'llevate tres por', '¡Perdón, mozo!', '¿Qué me recomendás?', 'cerveza de litro', 'a punto', '¿Me cobrás?', '¿Cobran cubierto?',
  'una picada para dos', 'comprar unos remedios', '¿tomaste algo?', '¿me dejás acá?', 'seguir derecho', 'cargar nafta', 'a un par de cuadras', 'garantía de alquiler', 'da al contrafrente',
  'se rompió el calefón', 'no anda la estufa', 'caja de ahorro', 'estado de cuenta', 'pagar en cuotas', 'es un embole', 'todo piola', 'se hace el vivo', '¿Cómo andás?', '¿Me hacés un favor?',
  'Disculpá la molestia', '¡Dale, buenísimo!', '¿Me podés ayudar?', '¿Qué contás?', 'Que pases lindo', 'A las órdenes', 'recibo de sueldo', 'estar a full', 'cobrar el aguinaldo', 'dar un examen',
  'hacer un paro', 'cursar una materia', '¿sale un asadito?', 'está re lindo', 'hace un frío bárbaro', 'se largó a llover', 'hay un viento bárbaro', 'salir de joda', 'quedó lavado', '¡pa, qué calor!',
  'armar la carpa', 'hacer fierros', 'jugar un fulbito', 'quedar hecho pelota', 'hacer un pique', '¿Cuánto sale la cuota?', 'ser hincha de', 'jugar un picado',
]
/** Said in Uruguay, and in Argentina another way (the toilet tank is «cisterna» and the plumber «sanitario» in Uruguay; «mochila» and «plomero» in Argentina). */
const URUGUAY = ['arreglar la cisterna']

/** Examples that named something only Uruguay has, under a phrase that is said in both countries: the same phrase, in a sentence that fits both. */
const EXAMPLES = {
  'un cuarto de': { example: 'Deme un cuarto de queso cremoso.', example_ru: 'Дайте мне двести пятьдесят граммов сливочного сыра.', example_en: 'Give me a quarter kilo of creamy cheese.' },
  'cargar la tarjeta': { example: 'Tengo que cargar la tarjeta antes de subir al colectivo.', example_ru: 'Мне нужно пополнить карту, прежде чем сесть в автобус.', example_en: 'I have to top up the card before I get on the bus.' },
  'estar al día con': { example: 'Es fundamental estar al día con el alquiler.', example_ru: 'Крайне важно не иметь задолженностей по аренде.', example_en: 'It is essential to be up to date with the rent.' },
  'Mil disculpas': { example: 'Mil disculpas, llegué tarde por el tránsito.', example_ru: 'Тысяча извинений, я опоздал из-за пробок.', example_en: 'A thousand apologies, I arrived late because of the traffic.' },
  'ser hincha de': { example: 'Es lindo ser hincha de un club desde chico.', example_ru: 'Приятно болеть за клуб с детства.', example_en: 'It is nice to be a fan of a club from childhood.' },
}

let changed = 0
for (const p of phrases) {
  const region = BOTH.includes(p.es) ? 'general' : URUGUAY.includes(p.es) ? 'uy' : p.region
  if (region !== p.region) { p.region = region; changed++ }
  const ex = EXAMPLES[p.es]
  if (ex && p.example !== ex.example) {
    if (!ex.example.includes(p.form)) throw new Error(`${p.es}: the new example does not contain «${p.form}»`)
    Object.assign(p, ex)
    changed++
  }
}
for (const es of [...BOTH, ...URUGUAY]) if (!phrases.some((p) => p.es === es)) throw new Error(`not in the sources: ${es}`)
for (const es of Object.keys(EXAMPLES)) if (!phrases.some((p) => p.es === es)) throw new Error(`not in the sources: ${es}`)
fs.writeFileSync(file, JSON.stringify(phrases, null, 1))
const count = (r) => phrases.filter((p) => p.region === r).length
console.log(`${changed} changes; now ${count('general')} for both countries, ${count('uy')} for Uruguay only`)

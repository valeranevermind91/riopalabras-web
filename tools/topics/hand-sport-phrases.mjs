// Hand corrections to the flash-lite phrases of «Спорт и спортзал», applied to candidates.json (run once, after `verify.mjs sport`).
// Cut: off topic, a free combination, or near-duplicates. Added: «jugar un picado», the kickabout sense the word card of «picado» does not teach.
import fs from 'node:fs'
import path from 'node:path'
import { ROOT } from '../gender/lib.mjs'

const OUT = path.join(ROOT, 'tools', 'topics', 'out')
const read = (name) => JSON.parse(fs.readFileSync(path.join(OUT, name), 'utf8'))
const CUT = ['sacarse la remera', 'dar una mano', 'ir a la pileta', 'hacerse pelota', 'ponerse las pilas', 'tomar un bondi', 'marcar tarjeta', '¿Me guardás el lugar?', 'dejar la vida']
const ADD = { topic: 'sport', phrase: 'jugar un picado', kind: 'phrase', ru: 'погонять в футбол (дворовый матч)', en: 'to have a kickabout', example: 'Los jueves vamos a jugar un picado con los del trabajo.', example_en: 'On Thursdays we go for a kickabout with the people from work.', example_ru: 'По четвергам мы ходим погонять в футбол с коллегами.', region: 'uy', register: 'informal', standard: '', note: '', fixed: 'добавлено вручную' }

const candidates = read('candidates.json')
const rejected = read('rejected.json')
const kept = candidates.filter((c) => !(c.topic === 'sport' && (CUT.includes(c.phrase) || c.phrase === ADD.phrase)))
for (const c of candidates) if (c.topic === 'sport' && CUT.includes(c.phrase)) rejected.push({ topic: 'sport', phrase: c.phrase, why: 'cut by hand' })
kept.push(ADD)
fs.writeFileSync(path.join(OUT, 'candidates.json'), JSON.stringify(kept, null, 1))
fs.writeFileSync(path.join(OUT, 'rejected.json'), JSON.stringify(rejected, null, 1))
console.log(`sport phrases: ${kept.filter((c) => c.topic === 'sport').length}`)

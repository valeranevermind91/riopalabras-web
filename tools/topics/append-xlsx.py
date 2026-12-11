"""Adds ONE topic to the review sheet without rebuilding it, so the owner's marks («Оставить?», «Убрать») stay as they are.
Usage: python3 tools/topics/append-xlsx.py <topic id> <title> <workbook.xlsx>   (reads out/candidates.json, out/capped-detail.json, public/words_enriched.json; saves over the workbook)"""
import json
import os
import sys
from copy import copy

from openpyxl import load_workbook
from openpyxl.worksheet.cell_range import MultiCellRange

topic, title, target = sys.argv[1:4]
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, '..', '..'))
out = os.path.join(here, 'out')
KIND = {'phrase': 'фраза', 'expression': 'выражение', 'idiom': 'идиома'}
REG = {'neutral': '', 'informal': 'разговорное', 'vulgar': 'грубое (понимать, не говорить)', 'offensive': 'оскорбительное'}

cands = [c for c in json.load(open(os.path.join(out, 'candidates.json'), encoding='utf-8')) if c['topic'] == topic]
detail = json.load(open(os.path.join(out, 'capped-detail.json'), encoding='utf-8'))[topic]
words = {w['es_word']: w for w in json.load(open(os.path.join(root, 'public', 'words_enriched.json'), encoding='utf-8'))}

wb = load_workbook(target)
phrases, sheet = wb['Фразы'], wb['Слова']
for ws in (phrases, sheet):
    if any(row[0] == title for row in ws.iter_rows(min_row=2, values_only=True)):
        sys.exit(f'«{title}» is already in the sheet «{ws.title}»: nothing changed')


def marks():
    return [r[11] for r in phrases.iter_rows(min_row=2, values_only=True) if r[11]], [r[9] for r in sheet.iter_rows(min_row=2, values_only=True) if r[9]]


before = marks()


def append(ws, values):
    """A new row that looks like the last one."""
    last = ws.max_row
    ws.append(values)
    for src, dst in zip(ws[last], ws[ws.max_row]):
        dst._style = copy(src._style)


for c in cands:
    note = '; '.join(x for x in [REG.get(c['register'], ''), c['note']] if x)
    append(phrases, [title, c['phrase'], c['ru'], c['en'], c['example'], c['example_ru'], c['example_en'], KIND[c['kind']], 'Уругвай' if c['region'] == 'uy' else 'везде', note, c['fixed'], None])
for i, r in enumerate(detail, start=1):
    w = words[r['word']]
    append(sheet, [title, i, r['shown'], r['word'] if r['word'] != r['shown'] else None, w['ru_translation'], w['en_translation'], w['pos'], r['usefulness'], w['rank'], None])

for dv in phrases.data_validations.dataValidation:
    dv.sqref = MultiCellRange(f'L2:L{phrases.max_row}')
phrases.auto_filter.ref = phrases.dimensions
sheet.auto_filter.ref = sheet.dimensions
assert marks() == before
wb.save(target)
print(f'added {len(cands)} phrases and {len(detail)} words; marks already there: {len(before[0])} phrases, {len(before[1])} words -> {target}')

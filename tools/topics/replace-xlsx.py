"""Rewrites the rows of ONE topic on the «Слова» sheet in place, keeping the other rows and the owner's marks. A mark on a word that stays in the topic stays with that word.
Usage: python3 tools/topics/replace-xlsx.py <topic id> <title> <workbook.xlsx>   (reads out/capped-detail.json and public/words_enriched.json; saves over the workbook)"""
import json
import os
import sys

from openpyxl import load_workbook

topic, title, target = sys.argv[1:4]
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, '..', '..'))
detail = json.load(open(os.path.join(here, 'out', 'capped-detail.json'), encoding='utf-8'))[topic]
words = {w['es_word']: w for w in json.load(open(os.path.join(root, 'public', 'words_enriched.json'), encoding='utf-8'))}

wb = load_workbook(target)
ws = wb['Слова']
rows = [row for row in ws.iter_rows(min_row=2) if row[0].value == title]
if len(rows) != len(detail):
    sys.exit(f'«{title}» has {len(rows)} rows and the new list {len(detail)}: nothing changed')
marks = {row[2].value: row[9].value for row in rows if row[9].value}
for i, (row, r) in enumerate(zip(rows, detail), start=1):
    w = words[r['word']]
    values = [title, i, r['shown'], r['word'] if r['word'] != r['shown'] else None, w['ru_translation'], w['en_translation'], w['pos'], r['usefulness'], w['rank'], marks.get(r['shown'])]
    for cell, value in zip(row, values):
        cell.value = value
wb.save(target)
lost = [word for word in marks if word not in {r['shown'] for r in detail}]
print(f'{len(rows)} rows of «{title}» rewritten; marks kept {len(marks) - len(lost)}, on words that left {lost} -> {target}')

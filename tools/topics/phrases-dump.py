# -*- coding: utf-8 -*-
import os, json
from openpyxl import load_workbook
wb = load_workbook(os.path.expanduser('~/Desktop/topic-sets-review-claude.xlsx'))
ph = wb['Фразы']
rows = []
for n, r in enumerate(ph.iter_rows(min_row=2, values_only=True), start=2):
    rows.append(dict(row=n, topic=r[0], phrase=r[1], ru=r[2], en=r[3], ex=r[4], ex_ru=r[5], ex_en=r[6], kind=r[7], where=r[8], note=r[9], fixed=r[10], mark=r[11], comment=r[12]))
json.dump(rows, open(os.environ['TMPDIR'] + '/phrases-marked.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('flagged rows')
for x in rows:
    if x['mark'] != 'да' or x['comment']:
        print(f"[{x['row']}] {x['topic']} | {x['phrase']} | {x['ru']} | {x['mark']} | M: {x['comment']}")

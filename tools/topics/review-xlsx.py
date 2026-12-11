"""The review sheet for topic sets. Sheet 1: new phrases (mark «да» in «Оставить?» to keep; only marked ones are used). Sheet 2: the capped, ranked word list of each topic (mark «x» in «Убрать» to take one out).
Usage: python3 tools/topics/review-xlsx.py [output.xlsx]   (reads tools/topics/out/candidates.json, capped-detail.json and public/words_enriched.json)"""
import json
import os
import sys

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.abspath(os.path.join(here, '..', '..'))
out = os.path.join(here, 'out')
target = sys.argv[1] if len(sys.argv) > 1 else os.path.join(out, 'topic-sets-review.xlsx')
RU = {
    'supermarket': 'Супермаркет и продукты', 'cafe': 'Кафе и ресторан', 'health': 'Врач и аптека', 'transport': 'Транспорт и такси',
    'housing': 'Аренда и дом', 'bank': 'Банк и документы', 'slang': 'Разговор и сленг', 'polite': 'Вежливость и приветствия',
    'work': 'Работа и учеба', 'leisure': 'Отдых, мате и погода', 'family': 'Семья и люди', 'shopping': 'Одежда и покупки', 'phone': 'Связь и интернет', 'time': 'Время, числа и даты',
    'sport': 'Спорт и спортзал',
}
ORDER = list(RU)
KIND = {'phrase': 'фраза', 'expression': 'выражение', 'idiom': 'идиома'}
REG = {'neutral': '', 'informal': 'разговорное', 'vulgar': 'грубое (понимать, не говорить)', 'offensive': 'оскорбительное'}

cands = json.load(open(os.path.join(out, 'candidates.json'), encoding='utf-8'))
cands.sort(key=lambda c: ORDER.index(c['topic']))
wb = Workbook()
head_fill = PatternFill('solid', fgColor='DDE6F0')
keep_fill = PatternFill('solid', fgColor='FFF7D6')


def style(ws, widths, keep_col):
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[chr(64 + i)].width = w
    for cell in ws[1]:
        cell.font = Font(bold=True)
        cell.fill = head_fill
        cell.alignment = Alignment(vertical='center', wrap_text=True)
    for row in ws.iter_rows(min_row=2, max_row=ws.max_row):
        for cell in row:
            cell.alignment = Alignment(vertical='top', wrap_text=True)
        row[1].font = Font(bold=True)
        row[keep_col].fill = keep_fill
    ws.freeze_panes = 'C2'
    ws.auto_filter.ref = ws.dimensions


ws = wb.active
ws.title = 'Фразы'
ws.append(['Тема', 'Фраза', 'Перевод (RU)', 'Перевод (EN)', 'Пример (ES)', 'Пример (RU)', 'Пример (EN)', 'Тип', 'Где говорят', 'Заметка', 'Исправлено', 'Оставить?'])
for c in cands:
    note = '; '.join(x for x in [REG.get(c['register'], ''), c['note']] if x)
    ws.append([RU[c['topic']], c['phrase'], c['ru'], c['en'], c['example'], c['example_ru'], c['example_en'], KIND[c['kind']], 'Уругвай' if c['region'] == 'uy' else 'везде', note, c['fixed'], None])
style(ws, [24, 28, 28, 28, 46, 46, 46, 12, 11, 36, 12, 11], 11)
dv = DataValidation(type='list', formula1='"да,нет"', allow_blank=True, showDropDown=False)
dv.errorTitle = 'Оставить?'
dv.error = 'да или нет (пусто = нет)'
dv.showErrorMessage = True
ws.add_data_validation(dv)
dv.add(f'L2:L{max(ws.max_row, 2)}')

detail = json.load(open(os.path.join(out, 'capped-detail.json'), encoding='utf-8'))
words = {w['es_word']: w for w in json.load(open(os.path.join(root, 'public', 'words_enriched.json'), encoding='utf-8'))}
ws2 = wb.create_sheet('Слова')
ws2.append(['Тема', '№', 'Слово (как в приложении)', 'В словаре', 'Перевод (RU)', 'Перевод (EN)', 'Часть речи', 'Полезность (1-10)', 'Место в частотном списке', 'Убрать из темы (x)'])
n = 0
for topic in ORDER:
    for i, r in enumerate(detail.get(topic, []), start=1):
        w = words[r['word']]
        ws2.append([RU[topic], i, r['shown'], r['word'] if r['word'] != r['shown'] else None, w['ru_translation'], w['en_translation'], w['pos'], r['usefulness'], w['rank'], None])
        n += 1
for i, w in enumerate([24, 5, 24, 16, 34, 30, 10, 12, 14, 14], start=1):
    ws2.column_dimensions[chr(64 + i)].width = w
for cell in ws2[1]:
    cell.font = Font(bold=True)
    cell.fill = head_fill
    cell.alignment = Alignment(vertical='center', wrap_text=True)
for row in ws2.iter_rows(min_row=2, max_row=ws2.max_row):
    row[2].font = Font(bold=True)
    row[9].fill = keep_fill
ws2.freeze_panes = 'D2'
ws2.auto_filter.ref = ws2.dimensions
rows = range(n)
wb.save(target)
print(f'{len(cands)} phrases, {len(rows)} word-topic rows -> {target}')

# -*- coding: utf-8 -*-
"""Writes the four mockup pages next to this file. python3 tools/topics/mockups/gen.py"""
import os
here = os.path.dirname(os.path.abspath(__file__))

HEAD = '''<!doctype html><html lang="ru" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=360">
<link rel="stylesheet" href="/src/fonts.css"><link rel="stylesheet" href="/src/index.css"><link rel="stylesheet" href="/topics.css"></head><body style="margin:0"><div class="phone">'''
TAIL = '</div></body></html>'

ICONS = {
 'supermarket': '<path d="M3 4h2l2.2 10.2a1 1 0 0 0 1 .8h8.6a1 1 0 0 0 1-.8L19.5 8H6"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
 'cafe': '<path d="M4 9h12v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/><path d="M16 10h2a2 2 0 0 1 0 4h-2M8 3v3M12 3v3"/>',
 'health': '<path d="M12 5v14M5 12h14"/><rect x="3.5" y="3.5" width="17" height="17" rx="4"/>',
 'transport': '<rect x="5" y="4" width="14" height="12" rx="3"/><path d="M5 11h14M8 19l1-3M16 19l-1-3"/><circle cx="9" cy="13.5" r=".6"/><circle cx="15" cy="13.5" r=".6"/>',
 'housing': '<path d="M4 11l8-7 8 7"/><path d="M6 10v9h12v-9M10 19v-5h4v5"/>',
 'bank': '<path d="M3 9l9-5 9 5M5 10v7M10 10v7M14 10v7M19 10v7M3 20h18"/>',
 'slang': '<path d="M5 5h14v10H11l-4 4v-4H5z"/>',
 'polite': '<path d="M8 12V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8c0 3-2 6-5.5 6S6 17 6 14v-2a1.5 1.5 0 0 1 2-1.4"/>',
 'work': '<rect x="3.5" y="7" width="17" height="12" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3.5 12.5h17"/>',
 'leisure': '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
 'sport': '<path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12"/>',
}
def svg(name, extra=''):
    return f'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{ICONS[name]}</svg>'
CHEV = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>'

def header(title, back=True):
    b = '<button type="button" class="back-link">‹ Назад</button>' if back else ''
    return f'<header class="screen-header">{b}<h1>{title}</h1></header>'

# ---- 1. Home with the entry row
home = HEAD + f'''
<main class="screen home">
  <header class="screen-header"><h1 class="brand home-title">Riopalabras</h1><div class="screen-header-actions"></div></header>
  <div class="home-status"><div class="streak"><span>5 дней подряд</span></div></div>
  <p class="home-advice">Сегодня учим новые слова: 10 штук, и день засчитается.</p>
  <button type="button" class="wotd"><span class="wotd-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/></svg></span><span class="wotd-body"><span class="wotd-label">Слово дня</span><span class="wotd-line"><span class="wotd-word">chamuyo</span><span class="wotd-translation">болтовня</span></span></span></button>
  <button type="button" class="topic-home-row" style="outline:2px dashed var(--teal);outline-offset:3px"><span class="ic">{svg('supermarket')}</span><span class="tx"><span class="l1">Новое · Темы</span><span class="l2">Слова и фразы по ситуациям</span></span>{CHEV}</button>
  <div class="home-spacer"></div>
  <div class="home-actions"><div class="home-tiles">
    <button class="tile tile-learn is-primary"><span class="tile-top"><span class="tile-icon"></span><span class="tile-count">10</span></span><span class="tile-text"><span class="tile-label">Учить</span><span class="tile-sub">новые слова</span></span></button>
    <button class="tile tile-review"><span class="tile-top"><span class="tile-icon"></span><span class="tile-count">23</span></span><span class="tile-text"><span class="tile-label">Повторить</span><span class="tile-sub">вспомнить выученное</span></span></button>
    <button class="tile tile-practice"><span class="tile-top"><span class="tile-icon"></span></span><span class="tile-text"><span class="tile-label">Практика</span><span class="tile-sub">игры и упражнения</span></span></button>
  </div></div>
</main>''' + TAIL

# ---- 2. Topics list
TOPICS = [
 ('supermarket', 'Супермаркет и продукты', 40, 12, 6, False),
 ('cafe', 'Кафе и ресторан', 40, 12, 0, False),
 ('health', 'Врач и аптека', 40, 12, 0, False),
 ('transport', 'Транспорт и такси', 40, 12, 0, False),
 ('housing', 'Аренда и дом', 40, 12, 0, False),
 ('bank', 'Банк и документы', 40, 12, 0, False),
 ('slang', 'Разговор и сленг', 30, 12, 0, False),
 ('polite', 'Вежливость и приветствия', 20, 12, 0, True),
 ('work', 'Работа и учеба', 40, 12, 0, True),
 ('leisure', 'Отдых, мате и погода', 40, 12, 0, True),
 ('sport', 'Спорт и спортзал', 40, 12, 0, True),
]
def card(t):
    id_, name, w, p, done, lav = t
    total = w + p
    pct = round(100 * done / total)
    meta = f'{w} слов · {p} фраз' + (f' · выучено {done}' if done else '')
    return f'<button type="button" class="topic-card"><span class="topic-ic{" lav" if lav else ""}">{svg(id_)}</span><span class="topic-body"><span class="topic-name">{name}</span><span class="topic-meta">{meta}</span><span class="topic-bar"><i style="width:{pct}%"></i></span></span>{CHEV}</button>'
lst = HEAD + f'''
<main class="screen">{header('Темы')}
<p class="topic-intro">Слова и фразы для жизни в Уругвае. Добавляйте то, что нужно сейчас: они придут в обычном темпе, по {10} в день вместе с остальными.</p>
<div class="topic-list" style="padding-bottom:20px">{''.join(card(t) for t in TOPICS)}</div>
</main>''' + TAIL

lst = lst.replace('<div class="phone">', '<div class="phone" style="height:auto">')  # all the topics in one picture, taller than a phone

# ---- 3. One topic: words
def trow(word, pos, tr, state, add=False, ex=None):
    dot = {'new':'', 'q':'', 'learning':'is-learning', 'done':'is-wellLearned'}[state]
    right = '<button type="button" class="trow-add">+ Добавить</button>' if add else {'q':'<span class="trow-state q">★ В очереди</span>','learning':'<span class="trow-state">В изучении</span>','done':'<span class="trow-state">Выучено</span>'}[state]
    line = f'<span class="word-row-line"><span class="word-row-tr">{tr}</span></span>' if not ex else f'<span class="trow-ex">{ex}</span>'
    return f'<div class="trow"><div class="trow-main"><span class="word-row-top"><span class="state-dot {dot}"></span><span class="word-row-head">{word}</span><span class="word-row-pos">{pos}</span></span>{line}</div>{right}</div>'

words = ''.join([
 trow('caja', 'сущ.', 'касса; коробка', 'done'),
 trow('precio', 'сущ.', 'цена', 'learning'),
 trow('agua', 'сущ.', 'вода', 'q'),
 trow('peso', 'сущ.', 'песо; вес', 'new', True),
 trow('bolsa', 'сущ.', 'пакет, сумка', 'new', True),
 trow('kilo', 'сущ.', 'килограмм', 'new', True),
 trow('pagar', 'гл.', 'платить', 'new', True),
 trow('comprar', 'гл.', 'покупать', 'new', True),
 trow('comida', 'сущ.', 'еда', 'new', True),
 trow('dulce', 'прил.', 'сладкий', 'new', True),
])
SUMMARY = '<div class="topic-summary"><span class="chip"><b>1</b> выучено</span><span class="chip"><b>1</b> в изучении</span><span class="chip"><b>1</b> в очереди</span><span class="chip"><b>37</b> новых</span></div>'
topic = HEAD + f'''
<main class="screen">{header('Супермаркет и продукты')}
{SUMMARY}
<div class="segmented" role="group"><button class="segment is-active"><span>Слова</span><span class="segment-count">40</span></button><button class="segment"><span>Фразы</span><span class="segment-count">12</span></button></div>
<button type="button" class="btn btn-primary add-all" style="margin-top:12px">Добавить все новые (37)</button>
<p class="add-all-note">Придут в очередь и будут учиться по 10 в день вместе с остальными</p>
<div>{words}</div>
<div class="shade"></div>
<div class="sheet" role="dialog"><h3>Добавить 37 слов?</h3><p>Они встанут в очередь: сначала самые нужные в этой ситуации. Учиться будете по 10 новых слов в день, из них до 7 из ваших добавленных, так что эти слова займут около недели. Свою цель можно изменить в настройках.</p><div class="row"><button class="btn btn-secondary">Отмена</button><button class="btn btn-primary">Добавить</button></div></div>
</main>''' + TAIL

# ---- 4. One topic: phrases, with the add-all confirmation open
def prow(es, ru, ex, state, add=False):
    return trow(es, 'фраза', ru, state, add)
phr = ''.join([
 prow('¿Cuánto sale?', 'Сколько стоит?', 'Me da dos kilos de naranjas. ¿Cuánto sale?', 'q'),
 prow('medio kilo de', 'полкило', 'Me pone medio kilo de carne picada.', 'new', True),
 prow('¿Precisa bolsita?', 'Вам нужен пакет?', 'Son quinientos pesos. ¿Precisa bolsita?', 'new', True),
 prow('un cuarto de', '250 граммов', 'Deme un cuarto de queso dambo.', 'new', True),
 prow('en un pago', 'без рассрочки', 'Con tarjeta de crédito en un pago, por favor.', 'new', True),
 prow('cambio de mil', 'сдача с тысячи', '¿Tiene cambio de mil?', 'new', True),
 prow('hacer el surtido', 'закупить продукты на месяц', 'Mañana cobro y hago el surtido.', 'new', True),
])
phrases = HEAD + f'''
<main class="screen">{header('Супермаркет и продукты')}
{SUMMARY.replace('37', '11').replace('1</b> в очереди','1</b> в очереди')}
<div class="segmented" role="group"><button class="segment"><span>Слова</span><span class="segment-count">40</span></button><button class="segment is-active"><span>Фразы</span><span class="segment-count">12</span></button></div>
<button type="button" class="btn btn-primary add-all" style="margin-top:12px">Добавить все новые (11)</button>
<p class="add-all-note">Фразы сохранятся как ваши слова: их можно менять и удалять</p>
<div>{phr}</div>
</main>''' + TAIL

for name, html in [('01-home.html', home), ('02-topics.html', lst), ('03-topic-words.html', topic), ('04-topic-phrases.html', phrases)]:
    open(os.path.join(here, name), 'w', encoding='utf-8').write(html)
print('ok')

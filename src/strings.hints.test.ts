import { describe, expect, it } from 'vitest'
import { TOUR_STEPS } from './data/tourSteps'
import { en } from './strings'
import { ru } from './strings.ru'

// The words of the one-time hints (data/hints.ts). The Russian is the owner's, word for word; the English is drafted to match.

describe('the card about the bot and the bubbles in Review', () => {
  it('say, in Russian, what the owner wrote (the second bubble is in «вы»)', () => {
    expect(ru.hints.tour.bot).toEqual({ title: 'Слово голосом', text: 'Не знаете, как сказать по-испански? Скажите боту по-русски, голосом или текстом: он покажет перевод и добавит слово в изучение.' })
    expect(ru.home.botCard.text).toBe('Скажите боту слово по-русски\u00a0— оно попадет в изучение')
    expect(ru.hints.reviewRating).toBe('Оцените, насколько хорошо вы помнили слово\u00a0— от этого зависит, когда оно вернется.')
    expect(ru.hints.reviewSpacing).toBe('Слово лучше всего запоминается, если повторить его как раз тогда, когда начинаете забывать. Поэтому трудные слова будут приходить чаще, а знакомые\u00a0— все реже.')
  })

  it('say the same in English, and none of them mentions a limit', () => {
    expect(en.hints.reviewRating).toBe('Rate how well you remembered the word — that decides when it comes back.')
    expect(en.hints.reviewSpacing).toContain('hard words come back more often')
    for (const text of [en.hints.tour.bot.text, en.home.botCard.text, ru.hints.tour.bot.text, ru.home.botCard.text]) expect(text).not.toMatch(/\d|limit|лимит|в день|a day/i)
  })
})

describe('the tour', () => {
  it('has the six steps, in this order: Learn, Review, Practice, the Words button at the top, the Word of the day, the card about the bot (left out where there is no card)', () => {
    expect(TOUR_STEPS.map((s) => s.id)).toEqual(['learn', 'review', 'practice', 'words', 'wotd', 'bot'])
    expect(TOUR_STEPS.map((s) => s.target)).toEqual(['tile-learn', 'tile-review', 'tile-practice', 'words', 'wotd', 'bot'])
  })

  it('says, in Russian, what the owner wrote', () => {
    const t = ru.hints.tour
    expect([t.learn, t.review, t.practice, t.words, t.wotd]).toEqual([
      { title: 'Учить', text: 'Новые слова. Листайте карточки\u00a0— каждое слово сохраняется в ваш запас.' },
      { title: 'Повторить', text: 'Сюда слова возвращаются, когда их пора вспомнить. Начинайте день с повторения.' },
      { title: 'Практика', text: 'Упражнения на уже выученных словах.' },
      { title: 'Словарь', text: 'Все слова и поиск. Здесь же можно добавить свое слово.' },
      { title: 'Слово дня', text: 'Каждый день новое местное слово, просто для знакомства.' },
    ])
    expect([t.next, t.done, t.skip]).toEqual(['Далее', 'Готово', 'Пропустить'])
    expect(t.step(2, 5)).toBe('2 из 5')
  })

  it('says the same in English', () => {
    const t = en.hints.tour
    expect([t.learn.title, t.review.title, t.practice.title, t.words.title, t.wotd.title]).toEqual(['Learn', 'Review', 'Practice', 'Words', 'Word of the day'])
    expect([t.next, t.done, t.skip]).toEqual(['Next', 'Done', 'Skip'])
    expect(t.step(2, 5)).toBe('2 of 5')
  })
})

describe('the other hints', () => {
  it('the snackbar and the strip on the Learn tile, as decided', () => {
    expect([ru.hints.queuedNote, ru.hints.openLearn, ru.hints.queuedTile(2)]).toEqual(['Добавлено в очередь', 'Открыть «Учить»', 'в очереди: 2'])
    expect([en.hints.queuedNote, en.hints.openLearn, en.hints.queuedTile(2)]).toEqual(['Added to the learning queue', 'Open Learn', 'queued: 2'])
  })

  it('the two bubbles, in Russian as the owner wrote them', () => {
    expect(ru.hints.wordQueue).toBe('Хотите выучить это слово? Добавьте его\u00a0— оно появится в «Учить» раньше остальных')
    expect(ru.hints.homeWotd).toBe('Каждый день новое местное слово, просто для знакомства. Новые слова\u00a0— в «Учить»')
  })

  it('the end screen of the first batch, and the Settings row', () => {
    expect(ru.learn.firstBatchWhy).toBe('Завтра эти слова вернутся в «Повторить»\u00a0— так они запоминаются')
    expect(en.learn.firstBatchWhy).toBe('Tomorrow these words come back in Review — that is how they stick')
    expect([ru.settings.showHints, en.settings.showHints]).toEqual(['Показать подсказки снова', 'Show hints again'])
  })
})

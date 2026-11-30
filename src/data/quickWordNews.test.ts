import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { WHATS_NEW } from './whatsNew'

const PROXY = process.env.RIOPALABRAS_PROXY_DIR ?? '../riopalabras-proxy'

// The "What's new" entry for adding a word by sending the bot a voice message or a line of text. The Russian is the owner's to approve; the English is drafted to match.

describe('What\'s new: a word by voice', () => {
  const entry = WHATS_NEW.find((e) => e.id === 'quick-word')

  it('is the newest entry, dated history: it says what the bot now takes, not what the rule is', () => {
    expect(entry).toBeDefined()
    expect(WHATS_NEW[0].id).toBe('quick-word')
    expect(entry!.at).toMatch(/^2026-1[12]-\d\dT\d\d:\d\d$/)
    for (const e of WHATS_NEW.slice(1)) expect(entry!.at >= e.at, e.id).toBe(true)
  })

  it('has the Russian and the English, with the same four points: voice or text, the queue, an own word when the app has none, the buttons', () => {
    expect(entry!.ru.title).toBe('Слово голосом')
    expect(entry!.ru.text).toBe('Теперь можно отправить боту голосовое сообщение или строку текста со словом или короткой фразой, по-русски или по-испански, и слово попадет в очередь изучения. Если такого слова в приложении нет, бот добавит его в ваши слова. Под ответом есть кнопки «Другой вариант» и «Не добавлять». Пока можно добавить до трех слов в день.')
    expect(entry!.en.title).toBe('A word by voice')
    expect(entry!.en.text).toBe('You can now send the bot a voice message or a line of text with a word or a short phrase, in Russian or in Spanish, and the word goes into your learning queue. If the app does not have the word, the bot adds it to your own words. Under the answer there are the buttons “Another option” and “Don\'t add”. For now you can add up to three words a day.')
  })

  it('names the bot\'s buttons as the bot shows them', () => {
    expect(entry!.ru.text).toContain('«Другой вариант»')
    expect(entry!.ru.text).toContain('«Не добавлять»')
  })
})

describe.skipIf(!existsSync(`${PROXY}/quickword-strings.js`))('the entry and the bot say the same', () => {
  it('the buttons are named in the entry as the bot\'s own strings name them, in both languages, and the daily limit it mentions is the bot\'s', () => {
    const bot = readFileSync(`${PROXY}/quickword-strings.js`, 'utf8')
    expect(bot).toContain("buttonOther: 'Другой вариант'")
    expect(bot).toContain("buttonSkip: 'Не добавлять'")
    expect(bot).toContain("buttonOther: 'Another option'")
    expect(bot).toContain("buttonSkip: 'Don\\'t add'")
    expect(readFileSync(`${PROXY}/quickword.js`, 'utf8')).toContain('const DAILY_LIMIT = 3;')
  })
})

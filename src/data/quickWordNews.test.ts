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

  it('has the Russian and the English: a voice message or text, Russian or Spanish, the bot answers in Spanish and queues the word, up to three a day for now', () => {
    expect(entry!.ru.title).toBe('Слово голосом')
    expect(entry!.ru.text).toBe('Отправьте боту голосовое сообщение или текст со словом или короткой фразой — по-русски или по-испански. Бот ответит по-испански и добавит слово в очередь изучения. Пока можно до трех слов в день.')
    expect(entry!.en.title).toBe('A word by voice')
    expect(entry!.en.text).toBe('Send the bot a voice message or text with a word or a short phrase, in Russian or in Spanish. The bot answers in Spanish and adds the word to your learning queue. For now, up to three words a day.')
  })
})

describe.skipIf(!existsSync(`${PROXY}/quickword-strings.js`))('the entry and the bot say the same', () => {
  it('the daily limit the entry mentions (three) is the bot\'s', () => {
    expect(readFileSync(`${PROXY}/quickword.js`, 'utf8')).toContain('const DAILY_LIMIT = 3;')
  })
})

import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { WHATS_NEW } from './whatsNew'

const PROXY = process.env.RIOPALABRAS_PROXY_DIR ?? '../riopalabras-proxy'

// The "What's new" entry for adding a word by sending the bot a voice message or a line of text. The Russian is the owner's own wording (2026-12-02, put into the formal «вы» that whatsNew.test.ts requires); the English is drafted to match.

describe('What\'s new: a word by voice', () => {
  const entry = WHATS_NEW.find((e) => e.id === 'quick-word')

  it('is dated history: it says what the bot now takes, not what the rule is, and is newer than every entry after it (the two buttons after Again, Russian button names, rating buttons, feedback replies and reminder times entries are the ones newer)', () => {
    expect(entry).toBeDefined()
    expect(WHATS_NEW.map((e) => e.id).slice(0, 9)).toEqual(['dictionary-words-free', 'topic-sets', 'two-buttons-after-again', 'guess-first', 'russian-button-names', 'rating-when', 'reminder-times', 'feedback-replies', 'quick-word'])
    expect(entry!.at).toMatch(/^2026-1[12]-\d\dT\d\d:\d\d$/)
    for (const e of WHATS_NEW.slice(8)) expect(entry!.at >= e.at, e.id).toBe(true)
  })

  it('is dated the day it ships, 2 December 2026', () => {
    expect(entry!.at.slice(0, 10)).toBe('2026-12-02')
  })

  it('has the Russian and the English: the point is not the translation but that the word goes straight into learning; whole phrases too; no rule that can change (no daily limit)', () => {
    expect(entry!.ru.title).toBe('Слово голосом')
    expect(entry!.ru.text).toBe('Не знаете, как сказать по-испански? Скажите боту по-русски, голосом или текстом: он покажет перевод и сразу добавит слово в изучение. А ещё он понимает целые фразы!')
    expect(entry!.en.title).toBe('A word by voice')
    expect(entry!.en.text).toBe('Don\'t know how to say something in Spanish? Tell the bot in Russian, by voice or in text: it will show the translation and add the word to your learning right away. It understands whole phrases too!')
  })
})

// The entry no longer names the daily limit (a number that can change does not belong in dated history), so there is nothing here to keep in step with the bot's limit; what is
// kept in step is the positioning: the bot's greeting opens with the same question as the entry.
describe.skipIf(!existsSync(`${PROXY}/quickword-strings.js`))('the entry and the bot say the same', () => {
  it('the bot\'s greeting opens with the entry\'s question, in both languages', () => {
    const greeting = readFileSync(`${PROXY}/quickword-strings.js`, 'utf8')
    expect(greeting).toContain('Не знаете, как сказать по-испански?')
    expect(greeting).toContain('Don\\\'t know how to say something in Spanish?')
  })
})

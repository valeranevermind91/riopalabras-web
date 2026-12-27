import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { WHATS_NEW } from './whatsNew'

const PROXY = process.env.RIOPALABRAS_PROXY_DIR ?? '../riopalabras-proxy'

// The "What's new" entry for answering feedback in the bot: a person who writes to us from the app can now get the answer from the bot, and answer back. The Russian is the
// owner's to approve; the English is drafted to match.

describe('What\'s new: replies to feedback', () => {
  const entry = WHATS_NEW.find((e) => e.id === 'feedback-replies')

  it('is dated the day it ships (2 December 2026), and is newer than every entry after it (the two buttons after Again, Russian button names, rating buttons and reminder times entries are the ones newer)', () => {
    expect(entry).toBeDefined()
    expect(WHATS_NEW.map((e) => e.id).slice(0, 8)).toEqual(['dictionary-words-free', 'topic-sets', 'two-buttons-after-again', 'guess-first', 'russian-button-names', 'rating-when', 'reminder-times', 'feedback-replies'])
    expect(entry!.at.slice(0, 10)).toBe('2026-12-02')
    for (const e of WHATS_NEW.slice(7)) expect(entry!.at >= e.at, e.id).toBe(true)
  })

  it('says, in both languages, that we can now answer in the bot, and that the person can answer back; it names no rule that can change', () => {
    expect(entry!.ru.title).toBe('Ответы на ваши сообщения')
    expect(entry!.ru.text).toBe('Теперь мы можем ответить вам прямо в боте. Напишите нам через приложение\u00a0— ответ придет в чат с ботом, и там же можно продолжить разговор.')
    expect(entry!.en.title).toBe('Replies to your messages')
    expect(entry!.en.text).toBe('We can now reply to you right in the bot. Write to us through the app: the answer arrives in your chat with the bot, and you can continue the conversation there.')
  })
})

describe.skipIf(!existsSync(`${PROXY}/feedback-reply.js`))('the entry and the bot say the same', () => {
  it('the bot lets the author answer back with a Reply, in text only, which is what the entry says', () => {
    const source = readFileSync(`${PROXY}/feedback-reply.js`, 'utf8')
    expect(source).toContain("thread.side === 'author'")
    expect(source).toContain('forwardToAdmin')
  })
})

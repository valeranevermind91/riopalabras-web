import { describe, expect, it } from 'vitest'
import { WHATS_NEW } from './whatsNew'

describe("What's new: choosing the reminder times", () => {
  const entry = WHATS_NEW.find((e) => e.id === 'reminder-times')

  it('is dated the day it ships (4 December 2026), and newer than every entry after it (the two buttons after Again, Russian button names and rating buttons entries are the ones newer)', () => {
    expect(entry).toBeDefined()
    expect(WHATS_NEW.map((e) => e.id).slice(0, 7)).toEqual(['dictionary-words-free', 'topic-sets', 'two-buttons-after-again', 'guess-first', 'russian-button-names', 'rating-when', 'reminder-times'])
    expect(entry!.at.slice(0, 10)).toBe('2026-12-04')
    for (const e of WHATS_NEW.slice(6)) expect(entry!.at >= e.at, e.id).toBe(true)
  })

  it('says, in both languages, that the time can be chosen, up to three a day, in half-hour steps; the Russian is the owner\'s', () => {
    expect(entry!.en.text).toBe('You can now choose when to be reminded: up to three times a day, in half-hour steps (Settings → Notifications).')
    expect(entry!.ru.text).toBe('Теперь можно выбрать, когда напоминать: до трех раз в день, с шагом в полчаса (Настройки → Уведомления).')
  })
})

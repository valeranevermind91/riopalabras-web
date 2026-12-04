import { describe, expect, it } from 'vitest'
import { readDeepLink, withoutDeepLink } from './deepLink'

describe('a link into the app', () => {
  it('asks for the reminders with ?open=reminders, and for nothing else', () => {
    expect(readDeepLink('?open=reminders')).toBe('reminders')
    expect(readDeepLink('?x=1&open=reminders')).toBe('reminders')
    for (const search of ['', '?', '?open=', '?open=Reminders', '?open=settings', '?open=reminders2', '?other=reminders']) expect(readDeepLink(search), search).toBeNull()
  })

  it('is taken out of the address without touching the rest of it, the hash included (Telegram puts the launch data there)', () => {
    expect(withoutDeepLink('/', '?open=reminders', '')).toBe('/')
    expect(withoutDeepLink('/', '?open=reminders', '#tgWebAppData=a%3Db&tgWebAppVersion=8.0')).toBe('/#tgWebAppData=a%3Db&tgWebAppVersion=8.0')
    expect(withoutDeepLink('/app', '?lang=ru&open=reminders&x=1', '#h')).toBe('/app?lang=ru&x=1#h')
  })

  it('leaves an address that has no such parameter alone: null, so nothing is replaced', () => {
    expect(withoutDeepLink('/', '', '')).toBeNull()
    expect(withoutDeepLink('/', '?lang=ru', '#h')).toBeNull()
  })
})

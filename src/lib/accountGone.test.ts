import { describe, expect, it, vi } from 'vitest'
import { createFakeServer, initDataFor } from '../testing/fakeServer'
import { accountGone, createAccountWatch, forgetAccount } from './accountGone'

const memory = () => {
  const store = new Map<string, string>()
  return { store, getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }
}

/** The real supabase-js client, signed in as a new account of the fake server. */
async function signedIn() {
  const fake = createFakeServer()
  const sessions = memory()
  const client = fake.client(sessions)
  const session = await (await fake.fetch('https://proxy.test/auth/telegram', { method: 'POST', body: JSON.stringify({ initData: initDataFor(7) }) })).json()
  await client.auth.setSession(session)
  return { fake, client, sessions, userId: fake.users.get(7)! }
}

const PER_ACCOUNT = ['riopalabras.writeQueue.v1.', 'riopalabras.reviewLog.learnedAt.v1.', 'riopalabras.dailyMetrics.v1.', 'riopalabras.funnel.v1.']
function deviceWith(...users: string[]) {
  const device = memory()
  for (const user of users) for (const key of [...PER_ACCOUNT.map((p) => p + user), `riopalabras.writeQueue.v1.${user}.log`]) device.setItem(key, 'x')
  device.setItem('riopalabras.theme.v1', 'dark')
  device.setItem('riopalabras.language.v1', 'ru')
  return device
}

describe('whether the account still exists', () => {
  it('is "gone" only when the auth server says there is no such user', async () => {
    const { fake, client, userId } = await signedIn()
    expect(await accountGone(client)).toBe(false)
    fake.deleteUser(userId)
    expect(await accountGone(client)).toBe(true)
  })

  it('is not "gone" when only the session is unknown, or the server cannot be reached', async () => {
    const lost = await signedIn()
    lost.fake.break.forgetSessions = true // session_not_found
    expect(await accountGone(lost.client)).toBe(false)
    const offline = await signedIn()
    offline.fake.deleteUser(offline.userId)
    offline.fake.break.networkDown = true
    expect(await accountGone(offline.client)).toBe(false)
  })
})

describe('leaving a deleted account', () => {
  it('removes that account\'s keys and no one else\'s, nor the theme and language', () => {
    const device = deviceWith('gone', 'other')
    forgetAccount('gone', device)
    expect([...device.store.keys()].filter((k) => k.includes('gone'))).toEqual([])
    expect([...device.store.keys()].filter((k) => k.includes('other'))).toHaveLength(5)
    expect(device.getItem('riopalabras.theme.v1')).toBe('dark')
    expect(device.getItem('riopalabras.language.v1')).toBe('ru')
  })

  it('signs out, gives up the queue, forgets the keys and reloads, once', async () => {
    const { fake, client, sessions, userId } = await signedIn()
    const device = deviceWith(userId)
    const reload = vi.fn()
    const abandon = vi.fn()
    const onLeaving = vi.fn()
    const watch = createAccountWatch(reload, onLeaving, device)
    watch.use({ abandon })
    await watch.check(client, userId)
    expect(reload).not.toHaveBeenCalled() // the account exists
    fake.deleteUser(userId)
    await Promise.all([watch.check(client, userId), watch.check(client, userId)])
    await watch.check(client, userId)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(abandon).toHaveBeenCalledTimes(1)
    expect(onLeaving.mock.calls).toEqual([[true]])
    expect([...sessions.store.keys()]).toEqual([])
    expect([...device.store.keys()].sort()).toEqual(['riopalabras.language.v1', 'riopalabras.theme.v1'])
  })

  it('keeps the session when another account\'s is already held', async () => {
    const { client, sessions } = await signedIn()
    const reload = vi.fn()
    await createAccountWatch(reload, undefined, deviceWith('old')).startOver(client, 'old', false)
    expect(reload).toHaveBeenCalledTimes(1)
    expect([...sessions.store.keys()]).toHaveLength(1)
  })
})

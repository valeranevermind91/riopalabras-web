import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { STEPS } from '../screens/onboardingSteps'
import { FUNNEL_PREFIX, FUNNEL_STEPS, createFunnel, funnelSender, type FunnelStep } from './funnel'
import type { StorageLike } from './queueStore'

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8')

function memory(): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>()
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

/** A server that takes what it is sent, or refuses while `down`. */
function server() {
  const got: FunnelStep[] = []
  const state = { down: false }
  return { got, state, send: async (step: FunnelStep) => (state.down ? false : (got.push(step), true)) }
}

describe('counting a new person’s steps', () => {
  it('counts nothing for someone who did not begin: a long-time learner finishing a batch is at no step', async () => {
    const s = server()
    const funnel = createFunnel('u', s.send, memory())
    funnel.hit('learn_batch_done')
    await settle()
    expect(s.got).toEqual([])
  })

  it('counts each step once, however often it is reached, in this run or a later one', async () => {
    const s = server()
    const storage = memory()
    const first = createFunnel('u', s.send, storage)
    first.begin()
    first.hit('intro_language')
    first.hit('intro_language')
    await settle()
    first.hit('intro_language')
    const later = createFunnel('u', s.send, storage)
    later.begin()
    later.hit('intro_language')
    later.hit('intro_about')
    await settle()
    expect(s.got).toEqual(['intro_language', 'intro_about'])
  })

  it('keeps what did not arrive, and sends it at the next step or the next start', async () => {
    const s = server()
    const storage = memory()
    const funnel = createFunnel('u', s.send, storage)
    funnel.begin()
    s.state.down = true
    funnel.hit('intro_done')
    await settle()
    expect(s.got).toEqual([])
    s.state.down = false
    createFunnel('u', s.send, storage)
    await settle()
    expect(s.got).toEqual(['intro_done'])
  })

  it('keeps one person’s steps apart from another’s on a shared device', async () => {
    const s = server()
    const storage = memory()
    createFunnel('a', s.send, storage).begin()
    createFunnel('b', s.send, storage).hit('learn_first_card')
    await settle()
    expect(s.got).toEqual([])
    expect([...storage.map.keys()]).toEqual([`${FUNNEL_PREFIX}a`])
  })

  it('never throws: no storage, broken storage, or a send that rejects', async () => {
    const broken: StorageLike = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('full') }, removeItem: () => {} }
    for (const storage of [null, broken]) {
      const funnel = createFunnel('u', async () => true, storage)
      funnel.begin()
      funnel.hit('intro_language')
    }
    const funnel = createFunnel('u', () => Promise.reject(new Error('offline')), memory())
    funnel.begin()
    funnel.hit('intro_language')
    await settle()
  })

  it('the call to the server carries the step and nothing else', async () => {
    const calls: unknown[][] = []
    const send = funnelSender({ rpc: (async (...args: unknown[]) => (calls.push(args), { error: null })) as never })
    expect(await send('offer_yes')).toBe(true)
    expect(calls).toEqual([['funnel_hit', { p_step: 'offer_yes' }]])
    expect(await funnelSender({ rpc: (async () => ({ error: { message: 'no such function' } })) as never })('offer_yes')).toBe(false)
  })
})

describe('the database and the app agree', () => {
  const sql = read('sql/funnel_steps.sql')

  it('the database accepts exactly the app’s steps', () => {
    const list = /array\[([\s\S]*?)\]/.exec(sql)![1]
    expect([...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])).toEqual([...FUNNEL_STEPS])
  })

  it('every screen of the intro has its step', () => {
    for (const { id } of STEPS) expect(FUNNEL_STEPS).toContain(`intro_${id}`)
  })

  it('the table holds a day, a step and a number: nothing that could say who', () => {
    const table = /create table if not exists public\.funnel_steps \(([\s\S]*?)\n\);/.exec(sql)![1]
    const columns = table.split('\n').map((line) => /^\s+([a-z_]+)\s+(date|text|integer|uuid|bigint|jsonb|timestamptz)\b/.exec(line)?.[1]).filter(Boolean)
    expect(columns).toEqual(['day', 'step', 'hits'])
  })
})

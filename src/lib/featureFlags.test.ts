import { describe, expect, it } from 'vitest'
import { createFlagStore } from './featureFlags'

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)))
  return { promise, resolve, reject }
}

describe('the flags held for the session', () => {
  it('are all off until the answer is in, and then exactly the ones named', async () => {
    const store = createFlagStore()
    expect(store.isOn('topic_sets')).toBe(false)
    expect(store.getSnapshot().status).toBe('idle')
    const answer = deferred<ReadonlySet<string>>()
    const loading = store.load('u1', () => answer.promise)
    expect(store.getSnapshot().status).toBe('loading')
    expect(store.isOn('topic_sets')).toBe(false) // on its way: off
    answer.resolve(new Set(['topic_sets']))
    await loading
    expect(store.getSnapshot().status).toBe('ready')
    expect(store.isOn('topic_sets')).toBe(true)
    expect(store.isOn('other')).toBe(false) // not named: off
  })

  it('a failed request is "all off", never a throw, and does not ask again for the same person', async () => {
    const store = createFlagStore()
    let asked = 0
    await expect(store.load('u1', async () => (asked++, Promise.reject(new Error('offline'))))).resolves.toBeUndefined()
    expect(store.getSnapshot().status).toBe('failed')
    expect(store.isOn('topic_sets')).toBe(false)
    await store.load('u1', async () => (asked++, new Set(['topic_sets'])))
    expect(asked).toBe(1) // one request at the start; the next open asks again
  })

  it('asks once for a person: the same person is not asked twice, a different one clears the first answer and is asked', async () => {
    const store = createFlagStore()
    let asked = 0
    const ask = (flags: string[]) => async () => (asked++, new Set(flags))
    await store.load('u1', ask(['topic_sets']))
    await store.load('u1', ask([]))
    expect(asked).toBe(1)
    expect(store.isOn('topic_sets')).toBe(true)
    const second = deferred<ReadonlySet<string>>()
    const pending = store.load('u2', () => second.promise)
    expect(store.isOn('topic_sets')).toBe(false) // the first person's flags are not the second's
    second.resolve(new Set())
    await pending
    expect(store.isOn('topic_sets')).toBe(false)
  })

  it('a late answer for a person who has gone is dropped, and signing out turns everything off', async () => {
    const store = createFlagStore()
    const slow = deferred<ReadonlySet<string>>()
    const loading = store.load('u1', () => slow.promise)
    store.clear() // signed out while it was on its way
    slow.resolve(new Set(['topic_sets']))
    await loading
    expect(store.isOn('topic_sets')).toBe(false)
    expect(store.getSnapshot().status).toBe('idle')
    await store.load('u2', async () => new Set(['topic_sets']))
    expect(store.isOn('topic_sets')).toBe(true)
    store.clear()
    expect(store.isOn('topic_sets')).toBe(false)
  })

  it('tells its listeners when the answer changes, and stops when they leave', async () => {
    const store = createFlagStore()
    let calls = 0
    const stop = store.subscribe(() => calls++)
    await store.load('u1', async () => new Set(['topic_sets']))
    expect(calls).toBe(2) // loading, ready
    stop()
    store.clear()
    expect(calls).toBe(2)
  })
})

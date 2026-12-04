import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FEATURE_FLAGS, fetchFlags, parseFlags } from './featureFlags'

describe('feature flags: what the server sends', () => {
  it('is an array of names; anything else, and anything in it that is not text, is no flag', () => {
    expect([...parseFlags(['topic_sets', 'other'])]).toEqual(['topic_sets', 'other'])
    expect([...parseFlags(['topic_sets', 5, null, { a: 1 }, ['x']])]).toEqual(['topic_sets'])
    for (const raw of [null, undefined, 'topic_sets', 7, { topic_sets: true }, true]) expect(parseFlags(raw).size, String(raw)).toBe(0)
  })

  it('is asked of one function with no argument, the signed-in person\'s own flags, and nothing else', async () => {
    const calls: unknown[][] = []
    const client = { rpc: async (...args: unknown[]) => (calls.push(args), { data: ['topic_sets'], error: null }) }
    expect([...(await fetchFlags(client as never))]).toEqual(['topic_sets'])
    expect(calls).toEqual([['my_feature_flags']]) // no user id to pass: it cannot be asked about anybody else
  })

  it('throws when the request fails, so the caller can treat it as "all off"', async () => {
    const client = { rpc: async () => ({ data: null, error: { message: 'function does not exist' } }) }
    await expect(fetchFlags(client as never)).rejects.toThrow('function does not exist')
  })

  it('knows topic_sets, the first flag', () => {
    expect(FEATURE_FLAGS).toContain('topic_sets')
  })

  it('never reads or writes the flag tables from the app: only the one function', () => {
    const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]))
    for (const file of files('src').filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f))) {
      const text = readFileSync(file, 'utf8')
      expect(text, file).not.toMatch(/from\(\s*['"](feature_flags|feature_overrides|app_admins)['"]/)
    }
  })

  it('is asked once, when the person is known, by App, and the answer is cleared when they are gone', () => {
    const app = readFileSync('src/App.tsx', 'utf8')
    expect(app).toContain('flagStore.load(userId, () => fetchFlags(client))')
    expect(app).toContain('flagStore.clear()')
  })
})
